// Webhook GitHub -> mise à jour immédiate de Kalyos sur le serveur « games ».
// Service séparé (127.0.0.1:9002), exposé par le Funnel sur /api/hooks/kalyos. Vérifie la signature HMAC
// (X-Hub-Signature-256) avec KALYOS_HOOK_SECRET, ne retient que les pushs sur main, puis écrit KALYOS_HOOK_TRIGGER :
// l'unité kalyos-update.path lance alors kalyos-update. Même principe que le webhook d'Ascendrya.
import { createHmac, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import { writeFileSync } from "node:fs";

const SECRET = process.env.KALYOS_HOOK_SECRET ?? "";
const TRIGGER = process.env.KALYOS_HOOK_TRIGGER ?? "/var/lib/kalyos/deploy.trigger";
const BRANCH_REF = `refs/heads/${process.env.KALYOS_HOOK_BRANCH ?? "main"}`;
const PORT = Number(process.env.KALYOS_HOOK_PORT ?? 9002);
const MAX_BODY = 1024 * 1024;
const log = (line) => console.log(`${new Date().toISOString()} ${line}`);

function signatureOk(body, header) {
  if (!SECRET || typeof header !== "string" || !header.startsWith("sha256=")) return false;
  const expected = Buffer.from("sha256=" + createHmac("sha256", SECRET).update(body).digest("hex"));
  const given = Buffer.from(header);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

async function handle(req, res) {
  const send = (code, text) => res.writeHead(code, { "Content-Type": "text/plain; charset=utf-8" }).end(text);
  if (req.method === "GET") return send(200, "ok");
  if (req.method !== "POST") return send(405, "Méthode non autorisée");
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) return send(413, "Trop volumineux");
    chunks.push(chunk);
  }
  const body = Buffer.concat(chunks);
  if (!signatureOk(body, req.headers["x-hub-signature-256"])) {
    log("webhook refusé : signature invalide");
    return send(401, "Signature invalide");
  }
  if (req.headers["x-github-event"] === "ping") return send(200, "pong");
  if (req.headers["x-github-event"] !== "push") return send(202, "ignoré");
  let payload;
  try {
    payload = JSON.parse(body.toString("utf8"));
  } catch {
    return send(400, "JSON invalide");
  }
  if (payload.ref !== BRANCH_REF) return send(202, "autre branche, ignoré");
  writeFileSync(TRIGGER, `${Date.now()} ${payload.after ?? ""}\n`);
  log(`push sur main (${String(payload.after ?? "").slice(0, 8)}) : mise à jour demandée`);
  return send(202, "mise à jour demandée");
}

if (!SECRET) {
  console.error("KALYOS_HOOK_SECRET manquant");
  process.exit(1);
}
createServer((req, res) => handle(req, res).catch(() => res.writeHead(500).end())).listen(PORT, "127.0.0.1", () =>
  log(`écoute sur 127.0.0.1:${PORT}`),
);
