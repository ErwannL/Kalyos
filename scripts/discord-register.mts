import { COMMANDS } from "../src/lib/discord/commands";

// Enregistre les commandes slash (globales) : PUT remplace l'ensemble. Secrets lus dans l'environnement.
const appId = process.env.DISCORD_APPLICATION_ID;
const token = process.env.DISCORD_BOT_TOKEN;
if (!appId || !token) {
  console.error("DISCORD_APPLICATION_ID et DISCORD_BOT_TOKEN sont requis.");
  process.exit(1);
}
if (!/^\d+$/.test(appId)) {
  console.error("DISCORD_APPLICATION_ID invalide.");
  process.exit(1);
}
// DISCORD_GUILD_ID (facultatif) : enregistrement instantané sur un serveur de test.
const guild = process.env.DISCORD_GUILD_ID;
if (guild && !/^\d+$/.test(guild)) {
  console.error("DISCORD_GUILD_ID invalide.");
  process.exit(1);
}
const url = `https://discord.com/api/v10/applications/${appId}${guild ? `/guilds/${guild}` : ""}/commands`;
const res = await fetch(url, {
  method: "PUT",
  headers: { "Content-Type": "application/json", Authorization: `Bot ${token}` },
  body: JSON.stringify(COMMANDS),
  signal: AbortSignal.timeout(15_000),
});
if (!res.ok) {
  console.error(`Échec de l'enregistrement : HTTP ${res.status}`);
  process.exit(1);
}
console.log(`${COMMANDS.length} commande(s) enregistrée(s)${guild ? " sur le serveur de test" : " globalement"}.`);
