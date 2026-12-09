import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Non-régression (démo en échec, `DYNAMIC_SERVER_USAGE`) : le layout racine lit `headers()`/`cookies()` (nonce CSP, langue).
 * Une page publique qui déclare `generateStaticParams` ou `revalidate` est préparée comme statique au build ; sans base au
 * build (cas de Vercel et de la CI), ses pages générées à la demande répondent alors 500.
 */
function pages(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return pages(p);
    return /^(page|layout|route)\.tsx?$/.test(name) ? [p] : [];
  });
}

describe("rendu dynamique des routes", () => {
  it("le layout racine reste dynamique (connection)", () => {
    expect(readFileSync(join(__dirname, "layout.tsx"), "utf8")).toContain("await connection()");
  });

  it("aucune page ni layout ne déclare generateStaticParams ou revalidate", () => {
    const offenders = pages(__dirname).filter((f) =>
      /export\s+(const\s+revalidate\b|(async\s+)?function\s+generateStaticParams\b|const\s+generateStaticParams\b)/.test(
        readFileSync(f, "utf8"),
      ),
    );
    expect(offenders).toEqual([]);
  });
});
