import { expect, test, type APIRequestContext } from "@playwright/test";

/** Aperçu des liens (Discord) : balises rendues côté serveur et image servie à l'adresse qu'elles donnent. */
const meta = (html: string, key: string) =>
  new RegExp(`<meta (?:property|name)="${key}" content="([^"]*)"`).exec(html)?.[1]?.replaceAll("&amp;", "&").replaceAll("&#x27;", "'");

async function tags(request: APIRequestContext, path: string) {
  const html = await (await request.get(path)).text();
  return { description: meta(html, "og:description"), image: meta(html, "og:image"), twitter: meta(html, "twitter:image") };
}

for (const [path, start, suffix] of [
  ["/", /^Kalyos, studio indépendant d'Erwann, Pierre et Akan\. \d+ jeux? : Ascendrya/, ""],
  ["/en", /^Kalyos, the independent studio of Erwann, Pierre and Akan\. \d+ games?: Ascendrya/, "&lang=en"],
  ["/admin/connexion", /^Kalyos, studio indépendant/, ""],
] as const) {
  test(`aperçu de ${path} : description et image à l'empreinte courante`, async ({ request }) => {
    const { description, image, twitter } = await tags(request, path);
    expect(description).toMatch(start);
    expect(twitter).toBe(image);
    const url = new URL(image!);
    expect(`${url.pathname}${url.search}`).toMatch(new RegExp(`^/og-image\\.png\\?v=[0-9a-f]{12}${suffix}$`));

    const res = await request.get(`${url.pathname}${url.search}`);
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toBe("image/png");
    expect(res.headers()["x-content-type-options"]).toBe("nosniff");
    const png = await res.body();
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
  });
}

test("les anciennes adresses de l'image répondent encore, avec un cache court", async ({ request }) => {
  for (const path of ["/og-image.png", "/og-image.png?v=ancienne", "/en/og-image.png"]) {
    const res = await request.get(path);
    expect(res.status(), path).toBe(200);
    expect(res.headers()["cache-control"], path).toBe("public, max-age=300");
  }
});
