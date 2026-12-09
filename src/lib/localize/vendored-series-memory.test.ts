// @vitest-environment node
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const dir = join(process.cwd(), "vendor", "series-memory");
const manifest = readFileSync(join(dir, "VENDORED.md"), "utf8");
const listed = [...manifest.matchAll(/^- `([^`]+)` : ([0-9a-f]{64})$/gm)].map((m) => ({ file: m[1] as string, sha: m[2] as string }));

describe("copie figée @manga/series-memory", () => {
  it("VENDORED.md documente la source, la version et le commit complet", () => {
    expect(manifest).toContain("- Source : https://github.com/ErwannL/Manga");
    expect(manifest).toMatch(/^- Version : 1\.0\.0$/m);
    expect(manifest).toMatch(/^- Commit : [0-9a-f]{40}$/m);
    expect(manifest).toMatch(/^- Date de copie : \d{4}-\d{2}-\d{2}$/m);
    expect(listed.length).toBeGreaterThan(0);
  });

  it.each(listed)("$file est identique à la source (SHA-256)", ({ file, sha }) => {
    const actual = createHash("sha256").update(readFileSync(join(dir, file))).digest("hex");
    expect(actual, `${file} a été modifié : la copie est figée, recopier depuis Manga`).toBe(sha);
  });
});
