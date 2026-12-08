// @vitest-environment node
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(process.cwd(), "src/app/api/v1");

function routeFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? routeFiles(p) : name === "route.ts" ? [p] : [];
  });
}

/** Routes réellement implémentées : « METHOD /api/v1/chemin », segments dynamiques [x] -> {x}. */
function implemented(): string[] {
  return routeFiles(ROOT).flatMap((file) => {
    const segments = relative(ROOT, join(file, "..")).split(sep).filter(Boolean);
    const path = "/api/v1" + segments.map((s) => `/${s.replace(/^\[(.+)\]$/, "{$1}")}`).join("");
    const src = readFileSync(file, "utf8");
    const methods = [...src.matchAll(/export\s+(?:const|async function|function)\s+(GET|POST|PUT|PATCH|DELETE)\b/g)].map(
      (m) => m[1]!,
    );
    return methods.map((m) => `${m} ${path}`);
  });
}

/** Opérations déclarées dans le YAML (lecture ligne à ligne : « paths » > chemin > méthode). */
function documented(): string[] {
  const lines = readFileSync(join(process.cwd(), "openapi/v1.yaml"), "utf8").split("\n");
  const ops: string[] = [];
  let inPaths = false;
  let path = "";
  for (const line of lines) {
    if (/^\S/.test(line)) inPaths = line.startsWith("paths:");
    if (!inPaths) continue;
    const p = /^ {2}(\/\S*):\s*$/.exec(line);
    if (p) path = p[1]!;
    const m = /^ {4}(get|post|put|patch|delete):\s*$/.exec(line);
    if (m && path) ops.push(`${m[1]!.toUpperCase()} ${path}`);
  }
  return ops;
}

describe("openapi/v1.yaml", () => {
  it("documente chaque route de src/app/api/v1 (et seulement celles-ci)", () => {
    const impl = implemented().sort();
    expect(impl.length).toBeGreaterThanOrEqual(3);
    expect(documented().sort()).toEqual(impl);
  });
});
