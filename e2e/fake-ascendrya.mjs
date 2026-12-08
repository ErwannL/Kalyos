// Faux serveur Ascendrya pour les e2e : mêmes routes et formes de réponse que l'admin d'idleproject.
import { createServer } from "node:http";

const PORT = Number(process.env.FAKE_ASCENDRYA_PORT ?? 3199);
const USER = "kalyos-e2e";
const PASS = "fake-ascendrya-password";
const TOKEN = "fake-token";

const items = [
  { email: "jean.dupont@exemple.fr", consentVersion: "v1", consentAt: "2026-12-01T10:00:00Z", lang: "fr" },
  { email: "alice.smith@example.com", consentVersion: "v1", consentAt: "2026-12-02T10:00:00Z", lang: "en" },
  { email: "mystere@exemple.org", consentVersion: "v1", consentAt: "2026-12-03T10:00:00Z", lang: "unknown" },
  ...Array.from({ length: 57 }, (_, i) => ({
    email: `filler${String(i).padStart(2, "0")}@exemple.fr`,
    consentVersion: "v1",
    consentAt: "2026-11-15T10:00:00Z",
    lang: "fr",
  })),
];
const count = (l) => items.filter((i) => i.lang === l).length;

const send = (res, status, body) => {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
};

createServer((req, res) => {
  const url = new URL(req.url ?? "/", `http://localhost:${PORT}`);
  if (req.method === "POST" && url.pathname === "/api/admin/login") {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      let b = {};
      try {
        b = JSON.parse(raw);
      } catch {}
      if (b.username === USER && b.password === PASS) return send(res, 200, { token: TOKEN, username: USER, mustChange: false });
      send(res, 401, { error: "invalid" });
    });
    return;
  }
  if (req.headers.authorization !== `Bearer ${TOKEN}`) return send(res, 401, { error: "unauthorized" });
  if (url.pathname === "/api/admin/stats") {
    return send(res, 200, { accounts: 12, active24h: 3, active7d: 7, new7d: 2, preregistrations: items.length, preregistrations7d: 3 });
  }
  if (url.pathname === "/api/admin/preregistrations") {
    const limit = Math.min(200, Number(url.searchParams.get("limit") ?? 50));
    const offset = Number(url.searchParams.get("offset") ?? 0);
    const lang = url.searchParams.get("lang");
    const matching = lang ? items.filter((i) => i.lang === lang) : items;
    return send(res, 200, {
      total: items.length,
      matching: matching.length,
      byLang: { fr: count("fr"), en: count("en"), unknown: count("unknown") },
      items: matching.slice(offset, offset + limit),
    });
  }
  send(res, 404, { error: "not found" });
}).listen(PORT, () => console.log(`Faux Ascendrya sur :${PORT}`));
