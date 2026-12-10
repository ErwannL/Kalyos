import { createPrivateKey, sign } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
const key = createPrivateKey(readFileSync(process.env.DISCORD_PRIVATE_KEY_PEM));
const URL_ = "http://127.0.0.1:3300/api/discord/interactions";
const base = (extra) => ({ id: String(Math.floor(Math.random() * 1e17)), application_id: "111111111111111111", token: "interaction-token-local", version: 1, guild_id: "222222222222222222", channel_id: "333333333333333333", locale: "fr", guild_locale: "fr", app_permissions: "0", ...extra });
const user = { id: "444444444444444444", username: "joueur-local", global_name: "Joueur Local", discriminator: "0" };
const cmd = (name, options = []) => base({ type: 2, data: { id: "555555555555555555", name, type: 1, options }, member: { user, roles: [], permissions: "0" } });
const str = (name, value) => ({ name, type: 3, value });
const cases = [
  ["PING (type 1)", { type: 1, id: "1", application_id: "111111111111111111", version: 1, token: "x" }],
  ["/stats (tous les jeux)", cmd("stats")],
  ["/stats jeu:ascendrya", cmd("stats", [str("jeu", "ascendrya")])],
  ["/stats jeu:inexistant", cmd("stats", [str("jeu", "inexistant")])],
  ["/release jeu:ascendrya", cmd("release", [str("jeu", "ascendrya")])],
  ["/bug (titre, description, jeu, version)", cmd("bug", [str("titre", "Écran noir après la Renaissance"), str("description", "Après une Renaissance, l'écran reste noir pendant 10 s. Reproduit 2 fois."), str("jeu", "ascendrya"), str("version", "10.40.0")])],
  ["autocomplete jeu (type 4)", base({ type: 4, data: { id: "5", name: "stats", type: 1, options: [{ name: "jeu", type: 3, value: "asc", focused: true }] }, member: { user } })],
];
const out = [];
const post = async (label, raw, { ts = String(Math.floor(Date.now() / 1000)), badSig = false, noSig = false } = {}) => {
  let sig = sign(null, Buffer.from(ts + raw), key).toString("hex");
  if (badSig) sig = (sig[0] === "0" ? "1" : "0") + sig.slice(1);
  const headers = { "content-type": "application/json", "user-agent": "Discord-Interactions/1.0 (+https://discord.com)" };
  if (!noSig) Object.assign(headers, { "x-signature-ed25519": sig, "x-signature-timestamp": ts });
  const r = await fetch(URL_, { method: "POST", headers, body: raw });
  const text = await r.text();
  out.push({ label, request: { headers: noSig ? { "content-type": "application/json" } : { "X-Signature-Ed25519": sig.slice(0, 16) + "…", "X-Signature-Timestamp": ts }, body: JSON.parse(raw) }, response: { status: r.status, body: JSON.parse(text) } });
  console.log(`${label} -> ${r.status}\n  ${text.slice(0, 400)}`);
};
for (const [label, body] of cases) await post(label, JSON.stringify(body));
const ping = JSON.stringify(cases[0][1]);
await post("PING, signature altérée", ping, { badSig: true });
await post("PING, horodatage périmé (-1 h)", ping, { ts: String(Math.floor(Date.now() / 1000) - 3600) });
await post("PING, sans signature", ping, { noSig: true });
writeFileSync(process.env.OUT_JSON ?? "discord-run.json", JSON.stringify(out, null, 2));
