// Émulateur minimal de l'API Vercel Blob (put / delete / head / lecture) pour @vercel/blob 2.x via VERCEL_BLOB_API_URL.
import { createServer } from "node:http";
import { appendFileSync } from "node:fs";
const LOG = process.argv[2];
const PORT = 4010;
const store = new Map(); // pathname -> { storeId, access, contentType, bytes, etag, uploadedAt }
const log = (o) => appendFileSync(LOG, JSON.stringify({ at: new Date().toISOString(), ...o }) + "\n");
const storeIdOf = (auth) => (auth ?? "").replace(/^Bearer /, "").split("_")[3] ?? "";
const json = (res, code, obj) => { res.writeHead(code, { "content-type": "application/json" }).end(JSON.stringify(obj)); };
createServer((req, res) => {
  const chunks = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => {
    const body = Buffer.concat(chunks);
    const u = new URL(req.url, `http://127.0.0.1:${PORT}`);
    const auth = req.headers.authorization;
    const origHost = req.headers["x-orig-host"];
    if (req.method === "PUT" && u.searchParams.has("pathname")) {
      const pathname = u.searchParams.get("pathname");
      const storeId = storeIdOf(auth);
      const access = req.headers["x-vercel-blob-access"] ?? "public";
      if (store.has(pathname) && req.headers["x-allow-overwrite"] !== "1") {
        log({ op: "PUT", pathname, storeId, access, status: 409 });
        return json(res, 409, { error: { code: "blob_already_exists", message: "This blob already exists." } });
      }
      const etag = `"${(store.size + 1).toString(16)}-${body.length}"`;
      store.set(pathname, { storeId, access, contentType: req.headers["x-content-type"] ?? "application/octet-stream", bytes: body, etag, uploadedAt: new Date().toISOString() });
      const url = `https://${storeId}.${access}.blob.vercel-storage.com/${pathname}`;
      log({ op: "PUT", pathname, storeId, access, contentType: req.headers["x-content-type"], bytes: body.length, authorized: !!auth, status: 200 });
      return json(res, 200, { url, downloadUrl: `${url}?download=1`, pathname, contentType: req.headers["x-content-type"] ?? "application/octet-stream", contentDisposition: `inline; filename="${pathname.split("/").pop()}"`, etag });
    }
    if (req.method === "POST" && u.pathname === "/delete") {
      const { urls } = JSON.parse(body.toString());
      for (const x of urls) { const p = x.startsWith("http") ? new URL(x).pathname.slice(1) : x; store.delete(p); log({ op: "DELETE", pathname: p, status: 200 }); }
      return json(res, 200, {});
    }
    if (req.method === "GET" && u.searchParams.has("url")) {
      const raw = u.searchParams.get("url"); const p = raw.startsWith("http") ? new URL(raw).pathname.slice(1) : raw;
      const o = store.get(p); if (!o) return json(res, 404, { error: { code: "not_found", message: "not found" } });
      return json(res, 200, { url: `https://${o.storeId}.${o.access}.blob.vercel-storage.com/${p}`, downloadUrl: "", pathname: p, size: o.bytes.length, contentType: o.contentType, contentDisposition: "", cacheControl: "", uploadedAt: o.uploadedAt, etag: o.etag });
    }
    if (req.method === "GET" && u.pathname === "/_list") {
      return json(res, 200, [...store].map(([pathname, o]) => ({ pathname, storeId: o.storeId, access: o.access, contentType: o.contentType, size: o.bytes.length })));
    }
    if (req.method === "GET") { // lecture d'un blob (CDN simulé)
      const p = decodeURIComponent(u.pathname.slice(1));
      const o = store.get(p);
      if (!o) { log({ op: "READ", pathname: p, host: origHost, status: 404 }); return res.writeHead(404).end("not found"); }
      if (o.access === "private" && storeIdOf(auth) !== o.storeId) { log({ op: "READ", pathname: p, host: origHost, status: 401, note: "store privé sans jeton" }); return res.writeHead(401).end("unauthorized"); }
      log({ op: "READ", pathname: p, host: origHost, access: o.access, authorized: !!auth, status: 200 });
      return res.writeHead(200, { "content-type": o.contentType, "content-length": o.bytes.length, etag: o.etag, "access-control-allow-origin": "*" }).end(o.bytes);
    }
    log({ op: "UNHANDLED", method: req.method, url: req.url });
    json(res, 400, { error: { code: "bad_request", message: "unhandled by emulator" } });
  });
}).listen(PORT, "127.0.0.1", () => console.log(`blob emulator :${PORT}`));
