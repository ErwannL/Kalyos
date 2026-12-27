// Le changement d'adresse vu par un joueur, dans un vrai Chromium et avec les vrais noms (résolus en local) :
//   node test-navigateur.mjs        lancé par test-install.sh, une fois les deux adresses servies sur 127.0.0.1 (443 et 10000)
// CHROMIUM : chemin d'un Chromium déjà installé (sinon celui de Playwright).
import { chromium } from "@playwright/test";

const J = "https://kalyos.unicorn-geological.ts.net";
const A = "https://games.unicorn-geological.ts.net:10000";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || undefined,
  args: ["--host-resolver-rules=MAP *.unicorn-geological.ts.net 127.0.0.1", "--no-proxy-server"],
});
let failed = 0;
const ok = (condition, message) => {
  console.log(`${condition ? "ok   " : "ÉCHEC"} ${message}`);
  if (!condition) failed++;
};
const open = async () => {
  const context = await browser.newContext({ ignoreHTTPSErrors: true, locale: "fr-FR" });
  return { context, page: await context.newPage() };
};
const title = (page, start) => page.waitForFunction((t) => document.title.startsWith(t), start, { timeout: 30_000 });
/** Page vide à l'ancienne adresse, pour y lire et y écrire ce que garde le navigateur. */
const old = async (page) => {
  await page.route(`${A}/vide`, (r) => r.fulfill({ contentType: "text/html", body: "<title>vide</title>" }));
  await page.goto(`${A}/vide`);
};

{
  const { context, page } = await open();
  const saved = { "mcia:essai": "é\u{1F40D}\n\"'", deepsweep: '{"credits":777}', "tuer-hier.essai": "oui" };
  await old(page);
  await page.evaluate((s) => Object.entries(s).forEach(([k, v]) => localStorage.setItem(k, v)), saved);
  await page.goto(`${A}/?x=1`);
  await title(page, "Ghostline");
  ok(page.url() === `${J}/ghostline/?x=1`, `l'ancien lien mène à la nouvelle adresse : ${page.url()}`);
  const copied = await page.evaluate(() => ({ ...localStorage }));
  ok(Object.entries(saved).every(([k, v]) => copied[k] === v), "la progression est recopiée à l'identique");
  await old(page);
  ok((await page.evaluate(() => localStorage.length)) === 3, "rien n'est effacé à l'ancienne adresse");

  await page.goto(`${J}/octorail/`);
  await page.evaluate(() => localStorage.setItem("tuer-hier.essai", "plus loin"));
  await context.clearCookies();
  await page.goto(`${J}/tuer-hier/`);
  await title(page, "TUER HIER");
  ok((await page.evaluate(() => localStorage.getItem("tuer-hier.essai"))) === "plus loin", "cookies effacés : la progression récente n'est pas remplacée par l'ancienne");
  await context.close();
}
{
  const { context, page } = await open();
  await page.route(`${A}/**`, (r) => r.abort());
  await page.goto(`${J}/tuer-hier/`);
  await page.waitForSelector("#echec:not([hidden])", { timeout: 15_000 });
  await page.unroute(`${A}/**`);
  await page.click("#encore");
  await title(page, "TUER HIER");
  ok(true, "ancienne adresse injoignable : « Réessayer » marche une fois le réseau revenu");
  await context.close();
}
{
  const { context, page } = await open();
  await page.route(`${A}/**`, (r) => r.abort());
  await page.goto(`${J}/deep-sweep/jouer/`);
  await page.waitForSelector("#echec:not([hidden])", { timeout: 15_000 });
  await page.click("#jouer");
  await title(page, "Deep Sweep");
  ok(true, "« Jouer sans récupérer » ouvre le jeu");
  await context.close();
}
{
  const { context, page } = await open();
  await page.route("https://pirate.unicorn-geological.ts.net/", (r) =>
    r.fulfill({ contentType: "text/html", body: `<script>window.lu = false; addEventListener("message", () => { lu = true; });</script><iframe src="${A}/_demenagement/depart.html"></iframe>` }),
  );
  await page.goto("https://pirate.unicorn-geological.ts.net/");
  await page.waitForTimeout(1500);
  ok((await page.evaluate(() => window.lu)) === false, "un autre site ne peut pas lire la progression");
  await context.close();
}
{
  // Page chargée avant le changement (sans « Accept: text/html », donc sans redirection) : API et salons y répondent encore.
  const { context, page } = await open();
  const room = () =>
    page.evaluate(
      () =>
        new Promise((done) => {
          const ws = new WebSocket(`wss://${location.host}/ws`);
          ws.onopen = () => (done("ouvert"), ws.close());
          ws.onerror = () => done("refusé");
        }),
    );
  await page.route(`${A}/`, (r) => r.continue({ headers: { ...r.request().headers(), accept: "*/*" } }));
  await page.goto(`${A}/`);
  ok(page.url() === `${A}/` && (await room()) === "ouvert", "salons de Ghostline : une page restée ouverte à l'ancienne adresse marche encore");
  await context.addCookies([{ name: "demenage", value: "1", url: J }]);
  await page.goto(`${J}/ghostline/`);
  ok((await page.title()) === "Ghostline" && (await room()) === "ouvert", "salons de Ghostline à la nouvelle adresse");
  await context.close();
}
{
  // Kalyos, son admin et les jeux ont la même adresse : le code d'un jeu ne doit atteindre que son sous-dossier (« barriere », jeux.caddy).
  const { context, page } = await open();
  await context.addCookies([{ name: "demenage", value: "1", url: J }]);
  for (const jeu of ["ghostline", "tuer-hier"]) {
    await page.goto(`${J}/${jeu}/`);
    const lu = await page.evaluate(async (jeu) => {
      const statut = (adresse) => fetch(adresse).then((r) => r.status, () => "bloqué");
      const cadre = await new Promise((done) => {
        const f = document.createElement("iframe");
        const fini = () => { try { done(f.contentDocument.body.innerText ? "lu" : "bloqué"); } catch { done("bloqué"); } };
        f.onload = fini;
        f.src = "/admin";
        document.body.append(f);
        setTimeout(fini, 3000);
      });
      return { soi: await statut(`/${jeu}/api/info`), admin: await statut("/admin"), voisin: await statut("/deep-sweep/"), cadre };
    }, jeu);
    ok(lu.soi === 200 && [lu.admin, lu.voisin, lu.cadre].every((x) => x === "bloqué"), `${jeu} ne lit que son sous-dossier : ${JSON.stringify(lu)}`);
    for (const cible of ["/admin", "/api/internal/x", "/_demenagement/arrivee.js"]) {
      const [onglet] = await Promise.all([context.waitForEvent("page"), page.evaluate((c) => { window.onglet = window.open(c); }, cible)]);
      await onglet.waitForLoadState();
      // Témoin : sans la barrière, `document` d'une page de même adresse se lit.
      const main = await page.evaluate(() => { try { return window.onglet.closed ? "coupé" : `lu : ${window.onglet.document.URL}`; } catch { return "coupé"; } });
      ok(main === "coupé", `${jeu} n'a pas la main sur ${cible} ouvert dans un onglet (${main})`);
      await onglet.close();
    }
  }
  await context.close();
}
await browser.close();
process.exit(failed ? 1 : 0);
