import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { GameUpdate } from "@/lib/game-updates";

const updates = new Map<string, GameUpdate>();
vi.mock("@/lib/game-updates", () => ({ getGameUpdates: async () => updates }));

import { LatestNews, VersionFact } from "./GameUpdate";

const html = async (node: Promise<React.ReactNode>) => renderToStaticMarkup(<>{await node}</>);
// 31 décembre, 23 h 30 UTC : déjà le 1er janvier à Paris.
const publishedAt = new Date("2026-12-31T23:30:00Z");

beforeEach(() => updates.clear());

describe("version d'une fiche", () => {
  it("jeu inconnu : rien du tout", async () => {
    expect(await html(VersionFact({ slug: "x", lang: "fr" }))).toBe("");
    expect(await html(LatestNews({ slug: "x", lang: "fr" }))).toBe("");
  });

  it("version et date à l'heure de Paris ; sans numéro, la date seule", async () => {
    updates.set("x", { version: "2.4.0", publishedAt, history: [] });
    expect(await html(VersionFact({ slug: "x", lang: "fr" }))).toBe("<div><dt>Version</dt><dd>2.4.0, mise à jour le 1 janvier 2027</dd></div>");
    updates.set("x", { version: null, publishedAt, history: [] });
    expect(await html(VersionFact({ slug: "x", lang: "en" }))).toBe("<div><dt>Last update</dt><dd>1 January 2027</dd></div>");
    expect(await html(LatestNews({ slug: "x", lang: "fr" }))).toBe("");
  });

  it("nouveautés : la dernière version seulement, repliée", async () => {
    updates.set("x", {
      version: "2.4.0",
      publishedAt,
      history: [
        { version: "2.4.0", publishedAt: null, title: "La fosse", notes: "- une **baudroie**" },
        { version: "2.3.0", publishedAt, title: "Ancienne", notes: "" },
      ],
    });
    const out = await html(LatestNews({ slug: "x", lang: "fr" }));
    expect(out).toMatch(/^<details class="fiche-news"><summary>/);
    expect(out).toContain("Version 2.4.0");
    expect(out).toContain("<strong>baudroie</strong>");
    expect(out).not.toContain("Ancienne");
  });
});
