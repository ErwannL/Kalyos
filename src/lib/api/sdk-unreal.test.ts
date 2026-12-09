// @vitest-environment node
// Audit 258 : le SDK Unreal (non compilable ici) est vérifié statiquement contre le code et contre openapi/v1.yaml.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(process.cwd(), "sdk/unreal/KalyosSDK/Source/KalyosSDK");
const cpp = readFileSync(join(root, "Private/KalyosClient.cpp"), "utf8");
const header = readFileSync(join(root, "Public/KalyosClient.h"), "utf8");
const yaml = readFileSync(join(process.cwd(), "openapi/v1.yaml"), "utf8");

/** « VERB /chemin » des appels SendRequest, avec les segments variables normalisés. */
function sdkOperations(): string[] {
  const ops: string[] = [];
  for (const line of cpp.split("\n")) {
    const m = /SendRequest\(TEXT\("([A-Z]+)"\), (ServerUrl|GameUrl)\((.*?)\), /.exec(line);
    if (!m) continue;
    const parts = [...m[3]!.matchAll(/TEXT\("([^"]*)"/g)].map((x) => x[1]!.split("?")[0]!);
    let path = parts.join(m[3]!.includes("UrlEncode(") ? "{key}" : "");
    if (m[3]!.includes("UrlEncode(") && path.endsWith("/")) path += "{key}"; // clé suivie d'une variable (« Query »)
    path = path.replace("%d", "{slot}");
    ops.push(`${m[1]} ${m[2] === "GameUrl" ? "/api/v1/games/{slug}" : ""}${path}`);
  }
  return ops;
}

function documented(): Set<string> {
  const out = new Set<string>();
  let path = "";
  let inPaths = false;
  for (const line of yaml.split("\n")) {
    if (/^\S/.test(line)) inPaths = line.startsWith("paths:");
    if (!inPaths) continue;
    const p = /^ {2}(\/\S*):\s*$/.exec(line);
    if (p) path = p[1]!.replace("{key}", "{key}");
    const m = /^ {4}(get|post|put|delete):\s*$/.exec(line);
    if (m) out.add(`${m[1]!.toUpperCase()} ${path}`);
  }
  return out;
}

describe("sdk/unreal KalyosSDK", () => {
  it("construit ses URL à partir de BaseUrl (aucun identifiant « Base » non déclaré : le plugin ne compilerait pas)", () => {
    expect(header).toMatch(/FString\s+BaseUrl;/);
    expect(cpp).not.toMatch(/\bBase\s*\+/);
    expect(cpp).toMatch(/Root = BaseUrl/);
  });

  it("chaque appel du SDK correspond à une opération de openapi/v1.yaml", () => {
    const ops = sdkOperations();
    expect(ops.length).toBeGreaterThanOrEqual(11);
    const doc = documented();
    for (const op of ops) expect(doc.has(op), op).toBe(true);
  });
});
