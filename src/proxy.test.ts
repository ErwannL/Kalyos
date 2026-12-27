import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { HOSTED_PAGE_CSP } from "@/lib/hosted-page";
import { blobPublicOrigin, buildCsp, proxy } from "./proxy";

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

describe("langue anglaise : second passage du proxy après la réécriture /en", () => {
  // Rejoue ce que fait Next.js 16 : le proxy est rappelé sur la route réécrite, avec les en-têtes de requête qu'il a posés.
  async function twoPasses(url: string, clientHeaders: Record<string, string> = {}) {
    const { NextRequest } = await import("next/server");
    const { proxy } = await import("./proxy");
    const first = proxy(new NextRequest(url, { headers: clientHeaders }));
    const rewrite = first.headers.get("x-middleware-rewrite");
    const forwarded = new Headers(clientHeaders);
    for (const key of (first.headers.get("x-middleware-override-headers") ?? "").split(",").filter(Boolean)) {
      const value = first.headers.get(`x-middleware-request-${key}`);
      if (value !== null) forwarded.set(key, value);
    }
    const second = proxy(new NextRequest(rewrite ?? url, { headers: forwarded }));
    const finalHeaders = (res: Response) => ({
      lang: res.headers.get("x-middleware-request-x-lang"),
      path: res.headers.get("x-middleware-request-x-path"),
    });
    return { first, rewrite, second: finalHeaders(second), secondRes: second };
  }

  it("/en/studio reste en anglais au second passage", async () => {
    const r = await twoPasses("https://kalyos.test/en/studio");
    expect(r.rewrite).toBe("https://kalyos.test/studio");
    expect(r.second).toEqual({ lang: "en", path: "/studio" });
    expect(r.secondRes.headers.get("x-middleware-rewrite")).toBeNull();
  });

  it("/en (accueil) reste en anglais", async () => {
    expect((await twoPasses("https://kalyos.test/en")).second).toEqual({ lang: "en", path: "/" });
  });

  it("un client ne peut pas forcer l'anglais par en-tête, même avec un faux jeton", async () => {
    const { NextRequest } = await import("next/server");
    const { proxy } = await import("./proxy");
    const res = proxy(
      new NextRequest("https://kalyos.test/studio", { headers: { "x-lang": "en", "x-kalyos-lang-proof": "devine" } }),
    );
    expect(res.headers.get("x-middleware-request-x-lang")).toBe("fr");
    expect(res.headers.get("x-kalyos-lang-proof")).toBeNull();
  });

  it("le jeton n'est jamais renvoyé au client", async () => {
    const { first } = await twoPasses("https://kalyos.test/en/presse");
    expect(first.headers.get("x-kalyos-lang-proof")).toBeNull();
  });

  it("le français à la racine ne change pas", async () => {
    expect((await twoPasses("https://kalyos.test/presse")).second).toEqual({ lang: "fr", path: "/presse" });
  });
});

describe("page de jeu hébergée (/nordlys) : CSP stricte à la place de celle du site", () => {
  const csp = (path: string) => proxy(new NextRequest(`https://kalyos.test${path}`)).headers.get("content-security-policy");

  it("sur la page, ses fichiers et la version anglaise, mais nulle part ailleurs", () => {
    for (const path of ["/nordlys", "/nordlys/style.css", "/en/nordlys"]) expect(csp(path), path).toBe(HOSTED_PAGE_CSP);
    for (const path of ["/", "/nordlys-2", "/admin/nordlys", "/studio"]) expect(csp(path), path).toContain("'strict-dynamic'");
  });
});
