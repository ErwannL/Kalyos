import { sign } from "node:crypto";
import { expect, test } from "@playwright/test";
import { E2E_DISCORD_PRIVATE_KEY, E2E_PASSWORD } from "../playwright.config";

const post = (request: import("@playwright/test").APIRequestContext, body: unknown, opts: { badSig?: boolean; timestamp?: string } = {}) => {
  const raw = JSON.stringify(body);
  const timestamp = opts.timestamp ?? String(Math.floor(Date.now() / 1000));
  let signature = sign(null, Buffer.from(timestamp + raw), E2E_DISCORD_PRIVATE_KEY).toString("hex");
  if (opts.badSig) signature = signature.replace(/^./, signature[0] === "0" ? "1" : "0");
  return request.post("/api/discord/interactions", {
    data: raw,
    headers: { "Content-Type": "application/json", "X-Signature-Ed25519": signature, "X-Signature-Timestamp": timestamp },
  });
};

test("Discord : PING signé -> PONG ; signature invalide ou périmée -> 401", async ({ request }) => {
  const ok = await post(request, { type: 1 });
  expect(ok.status()).toBe(200);
  expect(await ok.json()).toEqual({ type: 1 });
  expect((await post(request, { type: 1 }, { badSig: true })).status()).toBe(401);
  expect((await post(request, { type: 1 }, { timestamp: String(Math.floor(Date.now() / 1000) - 3600) })).status()).toBe(401);
  const none = await request.post("/api/discord/interactions", { data: "{}", headers: { "Content-Type": "application/json" } });
  expect(none.status()).toBe(401);
});

test("Discord : /stats renvoie un embed", async ({ request }) => {
  const res = await post(request, { type: 2, data: { name: "stats", options: [] }, member: { user: { id: "1", username: "tester" } } });
  expect(res.status()).toBe(200);
  const json = await res.json();
  expect(json.type).toBe(4);
  expect(json.data.embeds[0].title).toContain("Statistiques");
  expect(json.data.allowed_mentions).toEqual({ parse: [] });
});

test("Discord : /bug sans Orqea -> visible dans /admin/bugs", async ({ request, page }) => {
  const title = `Bug e2e ${Date.now()}`;
  const res = await post(request, {
    type: 2,
    data: { name: "bug", options: [{ name: "titre", type: 3, value: title }, { name: "description", type: 3, value: "Ça plante au menu" }, { name: "jeu", type: 3, value: "ascendrya" }] },
    member: { user: { id: "42", username: "joueur-e2e" } },
  });
  const json = await res.json();
  expect(json.data.flags).toBe(64);
  expect(json.data.content).toContain("Merci");

  await page.goto("/admin/connexion");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Adresse e-mail").fill("editor@e2e.test");
  await page.getByLabel("Mot de passe").fill(E2E_PASSWORD);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/bugs");
  await expect(page.getByText(title)).toBeVisible();
  await expect(page.getByText(/joueur-e2e/)).toBeVisible();
});
