// @vitest-environment node
// Carte 273, lot 3 : les liens internes des .md de docs/ (et du README) pointent vers des fichiers existants,
// et les captures citées par les scripts vidéo existent dans demo/demo.spec.ts.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();

function markdownFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? markdownFiles(p) : p.endsWith(".md") ? [p] : [];
  });
}

/** Cibles des liens Markdown `[texte](cible)` hors blocs de code ; retire l'ancre, ignore http(s), mailto et ancres seules. */
function internalTargets(file: string): string[] {
  const text = readFileSync(file, "utf8").replace(/```[\s\S]*?```/g, "").replace(/`[^`\n]*`/g, "");
  const out: string[] = [];
  for (const m of text.matchAll(/\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
    const target = m[1]!;
    if (/^([a-z][a-z0-9+.-]*:|#)/i.test(target)) continue;
    out.push(decodeURI(target.split("#")[0]!));
  }
  return out;
}

const files = [...markdownFiles(join(root, "docs")), join(root, "README.md")];

describe("liens internes des documents", () => {
  it("trouve les documents attendus", () => {
    const guide = markdownFiles(join(root, "docs/guide")).map((f) => f.slice(root.length + 1));
    expect(guide).toContain("docs/guide/README.md");
    expect(guide).toContain("docs/guide/faq.md");
    expect(files.length).toBeGreaterThan(10);
  });

  for (const file of files) {
    it(`${file.slice(root.length + 1)} : liens internes valides`, () => {
      const broken = internalTargets(file).filter((t) => !existsSync(resolve(dirname(file), t)));
      expect(broken).toEqual([]);
    });
  }
});

describe("captures citées par les scripts vidéo", () => {
  const spec = readFileSync(join(root, "demo/demo.spec.ts"), "utf8");
  const known = new Set<string>();
  for (const m of spec.matchAll(/shot\(page, "([^"]+)"/g)) known.add(m[1]!);
  for (const m of spec.matchAll(/`accueil-\$\{mode\}-([^`]+)`/g)) for (const mode of ["3d", "lite"]) known.add(`accueil-${mode}-${m[1]}`);
  known.add("accueil-3d").add("accueil-lite-webgl-indisponible"); // choisi selon `mode` dans la spec

  for (const script of ["docs/video/script-presentation.md", "docs/video/script-presentation.en.md"]) {
    it(`${script} ne cite que des captures produites par la démo`, () => {
      const text = readFileSync(join(root, script), "utf8");
      const cited = [...text.matchAll(/`\d{2}-([a-z0-9-]+)\.png`/g)].map((m) => m[1]!);
      expect(cited.length).toBeGreaterThan(10);
      expect(cited.filter((c) => !known.has(c))).toEqual([]);
    });
  }
});
