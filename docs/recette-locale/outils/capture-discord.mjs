import { createServer } from "node:http";
import { appendFileSync } from "node:fs";
const LOG = process.argv[2];
createServer((req, res) => {
  const chunks = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => {
    const body = Buffer.concat(chunks).toString();
    appendFileSync(LOG, JSON.stringify({ at: new Date().toISOString(), method: req.method, url: req.url, host: req.headers["x-orig-host"] ?? req.headers.host, contentType: req.headers["content-type"], body: body ? JSON.parse(body) : null }) + "\n");
    res.writeHead(204).end();
  });
}).listen(4020, "127.0.0.1", () => console.log("capture discord :4020"));
