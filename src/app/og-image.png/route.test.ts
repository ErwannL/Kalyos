// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LevelItem } from "@/lib/content/tree";

const getGameTree = vi.fn<() => Promise<LevelItem<{ name: string; genre: string }>[]>>();
const renderPreview = vi.fn<(preview: unknown) => Promise<ArrayBuffer>>(async () => new ArrayBuffer(3));
vi.mock("@/lib/content/public", () => ({ getGameTree }));
vi.mock("@/lib/share/image", () => ({ renderPreview }));

const tree = (name: string): LevelItem<{ name: string; genre: string }>[] => [{ kind: "game", game: { name, genre: "Course" } }];
const get = async (query = "") => {
  const { GET } = await import("./route");
  return GET(new Request(`http://kalyos.test/og-image.png${query}`));
};
const fingerprint = async (name: string, lang: "fr" | "en" = "fr") => {
  const { buildPreview, previewFingerprint } = await import("@/lib/share/preview");
  return previewFingerprint(buildPreview(tree(name), lang, "http://localhost:3000"));
};

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("SITE_URL", "http://localhost:3000");
  renderPreview.mockClear();
  getGameTree.mockResolvedValue(tree("Ghostline"));
});

describe("GET /og-image.png", () => {
  it("garde longtemps l'adresse à l'empreinte courante, brièvement les autres", async () => {
    const current = await get(`?v=${await fingerprint("Ghostline")}`);
    expect(current.headers.get("content-type")).toBe("image/png");
    expect(current.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    for (const query of ["", "?v=ancienne", "?v=" + (await fingerprint("Ghostline", "en"))]) {
      expect((await get(query)).headers.get("cache-control")).toBe("public, max-age=300");
    }
  });

  it("ne dessine qu'une fois par contenu et par langue, quelle que soit l'adresse", async () => {
    await Promise.all([get(), get("?v=a"), get("?v=b&lang=<script>"), get("?lang=en"), get("?lang=en&v=c")]);
    expect(renderPreview).toHaveBeenCalledTimes(2);
    getGameTree.mockResolvedValue(tree("NORDLYS"));
    await get();
    expect(renderPreview).toHaveBeenCalledTimes(3);
  });

  it("ne garde pas longtemps une image sans jeu (base injoignable)", async () => {
    getGameTree.mockResolvedValue([]);
    const { buildPreview, previewFingerprint } = await import("@/lib/share/preview");
    const res = await get(`?v=${previewFingerprint(buildPreview([], "fr", "http://localhost:3000"))}`);
    expect(res.headers.get("cache-control")).toBe("public, max-age=300");
  });
});
