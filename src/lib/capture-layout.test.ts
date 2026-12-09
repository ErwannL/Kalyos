import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Recette #285 : le mode capture doit rester inaccessible sans E2E_TEST_ROUTES=1.
describe("mode capture : branchement dans le layout", () => {
  it("le layout n'active le pont que via captureEnabled(process.env), jamais une valeur codée en dur", () => {
    const layout = readFileSync("src/app/layout.tsx", "utf8");
    expect(layout).toContain("<CaptureBridge enabled={captureEnabled(process.env)} />");
  });

  it("le pont ne fait rien quand `enabled` est faux", () => {
    expect(readFileSync("src/components/CaptureBridge.tsx", "utf8")).toMatch(/if \(!enabled\) return;/);
  });
});
