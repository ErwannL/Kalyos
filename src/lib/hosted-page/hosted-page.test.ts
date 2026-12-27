import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HOSTED_PAGE_CSP, anchorRelativeLinks, createHostedPage } from "./index";
import { nordlysSource } from "./nordlys";

const SOURCE = "https://auteur.test/jeu/";
const HTML = '<html><link rel="stylesheet" href="style.css"><img src="img/a.jpg"><a class="dl" href="https://github.com/x/y.zip">Jeu</a></html>';
let files: Record<string, string>;
let down: boolean;
let clock: number;
const calls: string[] = [];
const fakeFetch = async (url: string) => {
  calls.push(url);
  if (down) throw new TypeError("fetch failed");
  const body = files[url.slice(SOURCE.length)];
  return body === undefined ? new Response("", { status: 404 }) : new Response(body);
};
const make = () => createHostedPage({ path: "/jeu", source: SOURCE }, { fetch: fakeFetch, now: () => clock });

beforeEach(() => {
  files = { "": HTML, "style.css": "body{}", "img/a.jpg": "photo" };
  down = false;
  clock = 1_000_000;
  calls.length = 0;
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("liens relatifs", () => {
  it("les rattache à notre adresse, sans toucher aux liens complets, aux ancres ni aux chemins absolus", () => {
    expect(anchorRelativeLinks(HTML, "/jeu")).toBe(
      '<html><link rel="stylesheet" href="/jeu/style.css"><img src="/jeu/img/a.jpg"><a class="dl" href="https://github.com/x/y.zip">Jeu</a></html>',
    );
    const kept = '<a href="#bas"></a><a href="/studio"></a><a href="mailto:a@b.c"></a><a href="?x=1"></a><a href="//cdn.test/a"></a>';
    expect(anchorRelativeLinks(kept, "/jeu")).toBe(kept);
    expect(anchorRelativeLinks('<img src="./img/a.jpg">', "/jeu")).toBe('<img src="/jeu/img/a.jpg">');
  });
});

describe("page hébergée", () => {
  it("sert la page et ses fichiers, sans script possible", async () => {
    const serve = make();
    const page = await serve();
    expect(page.status).toBe(200);
    expect(page.headers.get("content-type")).toBe("text/html; charset=utf-8");
    expect(page.headers.get("content-security-policy")).toBe(HOSTED_PAGE_CSP);
    expect(HOSTED_PAGE_CSP).toContain("default-src 'none'");
    expect(HOSTED_PAGE_CSP).not.toContain("script-src");
    expect(await page.text()).toContain('href="/jeu/style.css"');
    const css = await serve(["style.css"]);
    expect([css.status, css.headers.get("content-type"), await css.text()]).toEqual([200, "text/css; charset=utf-8", "body{}"]);
    const img = await serve(["img", "a.jpg"]);
    expect([img.status, img.headers.get("content-type")]).toEqual([200, "image/jpeg"]);
  });

  it("pose la CSP sans script sur toutes les réponses, erreurs et renvoi compris", async () => {
    const serve = make();
    const seen: number[] = [];
    const check = (res: Response) => {
      seen.push(res.status);
      expect(res.headers.get("content-security-policy"), String(res.status)).toBe(HOSTED_PAGE_CSP);
      expect(res.headers.get("x-content-type-options"), String(res.status)).toBe("nosniff");
    };
    check(await serve());
    check(await serve(["img", "a.jpg"]));
    check(await serve(["absent.css"]));
    check(await serve(["jeu.js"]));
    down = true;
    check(await serve(["img", "b.jpg"]));
    check(await make()());
    expect(seen).toEqual([200, 200, 404, 404, 502, 302]);
  });

  it("garde une copie 5 minutes, puis suit la nouvelle version", async () => {
    const serve = make();
    await Promise.all([serve(), serve()]);
    await serve();
    expect(calls).toHaveLength(1);
    files[""] = "<html>Version 2</html>";
    clock += 4 * 60_000;
    expect(await (await serve()).text()).not.toContain("Version 2");
    clock += 2 * 60_000;
    expect(await (await serve()).text()).toContain("Version 2");
  });

  it("GitHub injoignable : la dernière copie reste servie, avec un nouvel essai au bout de 30 secondes", async () => {
    const serve = make();
    await serve();
    down = true;
    clock += 6 * 60_000;
    for (let i = 0; i < 3; i++) expect((await serve()).status).toBe(200);
    expect(calls).toHaveLength(2);
    down = false;
    files[""] = "<html>Version 2</html>";
    clock += 31_000;
    expect(await (await serve()).text()).toContain("Version 2");
  });

  it("GitHub injoignable et aucune copie : renvoi vers la page de l'auteur, fichier en 502", async () => {
    down = true;
    const serve = make();
    const page = await serve();
    expect([page.status, page.headers.get("location")]).toEqual([302, SOURCE]);
    expect((await serve(["style.css"])).status).toBe(502);
  });

  it("refuse sans appeler GitHub les types de fichiers et les chemins inattendus", async () => {
    const serve = make();
    for (const path of [["jeu.js"], ["autre.html"], ["img", "a.svg"], ["..", "secret.txt"], [".git", "a.txt"], ["a b.css"], ["x?y.css"], ["style.css", ""], ["a", "b", "c", "d", "e.css"], ["constructor"]])
      expect((await serve(path)).status, path.join("/")).toBe(404);
    expect(calls).toEqual([]);
  });

  it("fichier absent chez l'auteur : 404, retenu 5 minutes ; la mémoire reste bornée et garde la page", async () => {
    const serve = make();
    await serve();
    expect((await serve(["absent.css"])).status).toBe(404);
    expect((await serve(["absent.css"])).status).toBe(404);
    expect(calls).toHaveLength(2);
    for (let i = 0; i < 100; i++) await serve([`f${i}.css`]);
    calls.length = 0;
    await serve();
    expect(calls).toEqual([]);
    await serve(["f0.css"]);
    expect(calls).toHaveLength(1);
  });

  it("fichier trop lourd : refusé", async () => {
    files["img/a.jpg"] = "x".repeat(5 * 1024 * 1024 + 1);
    expect((await make()(["img", "a.jpg"])).status).toBe(502);
  });
});

describe("source de NORDLYS", () => {
  it("la page d'Akan, sauf adresse d'essai valide", () => {
    const akan = "https://axolot691.github.io/nordlys-jeu/";
    expect(nordlysSource({})).toBe(akan);
    expect(nordlysSource({ NORDLYS_PAGE_URL: "http://localhost:3198/nordlys-jeu/" })).toBe("http://localhost:3198/nordlys-jeu/");
    for (const bad of ["", "file:///etc/", "http://localhost:3198/sans-barre", "nordlys"]) expect(nordlysSource({ NORDLYS_PAGE_URL: bad })).toBe(akan);
  });
});
