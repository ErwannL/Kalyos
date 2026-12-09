import { afterEach, describe, expect, it, vi } from "vitest";
import { blobPublicOrigin, buildCsp } from "./proxy";

describe("CSP img-src et BLOB_PUBLIC_BASE_URL (recette #285)", () => {
  afterEach(() => vi.restoreAllMocks());

  it("ajoute l'origine seule (sans chemin) d'une URL publique personnalisée", () => {
    const origin = blobPublicOrigin("https://cdn.kalyos.test/media/sous/dossier?x=1");
    expect(origin).toBe("https://cdn.kalyos.test");
    expect(buildCsp("n", false, origin)).toMatch(/img-src [^;]*https:\/\/\*\.public\.blob\.vercel-storage\.com https:\/\/cdn\.kalyos\.test(;|$)/);
  });

  it("ignore une valeur invalide avec un avertissement", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    for (const bad of ["pas une url", "http://cdn.test", "https://u:p@cdn.test", "javascript:alert(1)"]) expect(blobPublicOrigin(bad)).toBeNull();
    expect(warn).toHaveBeenCalledTimes(4);
    expect(String(warn.mock.calls[0]![0])).not.toContain("pas une url");
    expect(buildCsp("n", false, null)).not.toMatch(/img-src[^;]*cdn\.test/);
  });

  it("non définie : aucun avertissement", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect(blobPublicOrigin(undefined)).toBeNull();
    expect(warn).not.toHaveBeenCalled();
  });
});
