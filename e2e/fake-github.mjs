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

// Dernière version de Deep Sweep, lue par l'assistant (src/lib/game-updates). Les autres jeux répondent 404 : version inconnue.
const VERSION_SHA = "a".repeat(40);
const versionRoutes = [
  [
    "GET",
    /^\/repos\/ErwannL\/Deep-Sweep\/commits$/,
    (res) => send(res, 200, [{ sha: VERSION_SHA, commit: { message: "Deep Sweep 2.4.0 : version de test", committer: { date: "2026-10-05T10:00:00Z" } } }]),
  ],
  ["GET", new RegExp(`^/raw/ErwannL/Deep-Sweep/${VERSION_SHA}/site/VERSION$`), (res) => res.writeHead(200, { "content-type": "text/plain" }).end("2.4.0\n")],
];

// Page de NORDLYS (GitHub Pages d'Akan), en réduction : même structure et mêmes règles de sécurité que la vraie.
const NORDLYS = {
  "": ["text/html; charset=utf-8", `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>NORDLYS : télécharger le jeu</title>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self'; style-src 'self'; base-uri 'none'; form-action 'none'">
<link rel="icon" href="img/icone.png"><link rel="stylesheet" href="style.css"></head><body><h1>NORDLYS</h1>
<a class="dl" href="https://github.com/Axolot691/nordlys-jeu/releases/download/v1.0.0/NORDLYS-Windows.zip">Télécharger pour Windows</a>
<img src="img/icone.png" width="16" height="16" alt="Le garage"><a href="LICENCES.txt">Licences</a><script>document.title = "script exécuté"</script></body></html>`],
  "style.css": ["text/css; charset=utf-8", "body { background: rgb(7, 9, 12) url(img/icone.png); color: #f1efe9; }"],
  "LICENCES.txt": ["text/plain; charset=utf-8", "NORDLYS : ce qui vient d'ailleurs"],
  "img/icone.png": ["image/png", Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64")],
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
  ...demoSecretRoutes(),
  ...versionRoutes,
  [
    "GET",
    /^\/nordlys-jeu\/(.*)$/,
    (res, m) => {
      const file = NORDLYS[m[1]];
      if (!file) return send(res, 404, { message: "Not Found" });
      res.writeHead(200, { "content-type": file[0] });
      res.end(file[1]);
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
