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

// Repo de test du lot « audit automatique de release » : public, sous licence, mais le diff de la release contient un
// faux secret (construit par concaténation pour ne pas déclencher les scanners de secrets du repo Kalyos).
const DEMO_REPO = "/repos/kalyos-e2e/demo-secret";
const DEMO_HEAD = "f".repeat(40);
const FAKE_AWS_KEY = "AKI" + "A" + "QWERTYUIOPASDFGH";
const demoFiles = [
  { filename: "README.md", status: "modified", patch: "@@ -1,1 +1,2 @@\n # Demo\n+Nouvelle version" },
  { filename: "src/config.js", status: "added", patch: `@@ -0,0 +1,2 @@\n+export const region = "eu-west-3";\n+export const accessKey = "${FAKE_AWS_KEY}";` },
];
function demoSecretRoutes() {
  return [
    ["GET", new RegExp(`^${DEMO_REPO}$`), (res) => send(res, 200, { full_name: "kalyos-e2e/demo-secret", private: false, license: { spdx_id: "MIT" }, default_branch: "main" })],
    ["GET", new RegExp(`^${DEMO_REPO}/compare/[0-9a-f]{40}\\.\\.\\.[^/]+$`), (res) => send(res, 200, { total_commits: 1, files: demoFiles })],
    ["GET", new RegExp(`^${DEMO_REPO}/commits/([^/]+)$`), (res) => send(res, 200, { sha: DEMO_HEAD, files: demoFiles })],
    ["GET", new RegExp(`^${DEMO_REPO}/commits$`), (res) => send(res, 200, [{ sha: DEMO_HEAD }])],
  ];
}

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
  ...demoSecretRoutes(),
];

createServer((req, res) => {
  const url = new URL(req.url ?? "/", `http://localhost:${PORT}`);
  for (const [method, pattern, handler] of routes) {
    const m = pattern.exec(url.pathname);
    if (req.method === method && m) return handler(res, m, url);
  }
  send(res, 404, { message: "Not Found" });
}).listen(PORT, () => console.log(`Faux GitHub sur :${PORT}`));
