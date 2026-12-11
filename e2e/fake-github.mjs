// Faux serveur API GitHub pour les e2e (GITHUB_API_URL). Les routes sont des entrées de la table `routes` :
// un autre lot peut ajouter /repos/... en y ajoutant une entrée (motif RegExp -> gestionnaire).
import { createServer } from "node:http";

const PORT = Number(process.env.FAKE_GITHUB_PORT ?? 3198);

const USERS = {
  erwannl: { login: "ErwannL", type: "User" },
  "octocat-e2e": { login: "octocat-e2e", type: "User" },
  "kalyos-org": { login: "kalyos-org", type: "Organization" },
};

const send = (res, status, body) => {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
};

/** [méthode, motif sur le chemin, gestionnaire(res, match, url)] */
const routes = [
  [
    "GET",
    /^\/users\/([^/]+)$/,
    (res, m) => {
      const u = USERS[decodeURIComponent(m[1]).toLowerCase()];
      if (!u) return send(res, 404, { message: "Not Found" });
      send(res, 200, { ...u, html_url: `https://github.com/${u.login}` });
    },
  ],
];

createServer((req, res) => {
  const url = new URL(req.url ?? "/", `http://localhost:${PORT}`);
  for (const [method, pattern, handler] of routes) {
    const m = pattern.exec(url.pathname);
    if (req.method === method && m) return handler(res, m, url);
  }
  send(res, 404, { message: "Not Found" });
}).listen(PORT, () => console.log(`Faux GitHub sur :${PORT}`));
