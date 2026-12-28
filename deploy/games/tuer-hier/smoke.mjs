// Essai d'un serveur TUER HIER en marche, sans navigateur (Node 22 ou plus) :
//   node smoke.mjs <url>          http://127.0.0.1:8795/tuer-hier/ ou l'adresse publique
// Vérifie la page, ses règles de sécurité et ses fichiers, puis un salon à deux, en WebSocket et par le secours du jeu
// (SSE + POST) : création, entrée avec le code, mauvais code refusé, départ. Peut viser le jeu en ligne : il ne crée que ses
// propres salons, qui disparaissent avec lui, et reste loin des limites de demandes.
import assert from "node:assert/strict";

const [base] = process.argv.slice(2);
if (!base) {
  console.error("Usage : node smoke.mjs <url>");
  process.exit(1);
}
const url = new URL(base.endsWith("/") ? base : `${base}/`);
const get = (p, options) => fetch(new URL(p, url), { signal: AbortSignal.timeout(20000), ...options });
const post = (p, body) => get(p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

// 1. La page et ses règles de sécurité.
const page = await get("");
assert.equal(page.status, 200);
const csp = page.headers.get("content-security-policy") ?? "";
assert.match(csp, /default-src 'none'/);
assert.match(csp, /script-src 'self'/);
assert.doesNotMatch(csp, /unsafe/);
assert.equal(page.headers.get("x-content-type-options"), "nosniff");
const html = await page.text();
assert.match(html, /<title>TUER HIER<\/title>/);
const bare = await get(url.pathname.replace(/\/$/, ""), { redirect: "manual" });
assert.equal(bare.status, 308, "sans barre finale");
assert.equal(new URL(bare.headers.get("location"), bare.url).href, url.href, "sans barre finale : redirigé vers la page");

// 2. Ses fichiers, et un exemple de chaque sorte parmi ceux que le jeu charge ensuite.
const links = [...html.matchAll(/(?:src|href)="([^"#]+)"/g)].map((m) => m[1]);
assert.ok(links.includes("main.js") && links.includes("style.css"), `fichiers de la page : ${links}`);
const text = async (f) => (await get(f)).text();
const js = await text("main.js");
// Depuis la 0.6.10, les .bin arrivent en paquets, nommés dans avant.js ; main.js garde leurs noms d'origine, qui ne sont plus servis.
const packs = links.includes("avant.js") ? await text("avant.js") : js;
const sample = (code, ext) => code.match(new RegExp(`assets/[\\w/-]+\\.${ext}\\b`))?.[0] ?? assert.fail(`aucun fichier .${ext} dans le code du jeu`);
const TYPES = { js: "text/javascript", css: "text/css", webp: "image/webp", bin: "application/octet-stream" };
const files = [...new Set([...links, sample(packs, "bin"), sample(js, "webp")])];
for (const f of files) {
  assert.ok(!/^(\/|[a-z]+:)/i.test(f), `adresse non relative : ${f}`);
  const res = await get(f);
  assert.equal(res.status, 200, f);
  assert.ok(res.headers.get("content-type").startsWith(TYPES[f.split(".").at(-1)] ?? ""), `${f} : ${res.headers.get("content-type")}`);
  assert.ok((await res.arrayBuffer()).byteLength > 0, `${f} vide`);
}
for (const f of ["server.mjs", "server/server.mjs", "..%2fserver/server.mjs", "package.json"]) assert.ok([400, 404].includes((await get(f)).status), `${f} ne doit pas être servi`);

// 3. Les salons.
const info = await (await get("api/info")).json();
assert.deepEqual([info.ok, info.jeu, info.ws], [true, "tuer-hier", true]);
const hello = (name, code) => ({ t: "hello", v: info.version, name, ...(code && { code }) });

// Les messages reçus, et l'attente du premier, déjà là ou à venir, qui convient.
function mailbox() {
  const box = [];
  const waiting = new Set();
  return {
    put(m) {
      box.push(m);
      for (const look of [...waiting]) look();
    },
    next: (fits, what) =>
      new Promise((ok, no) => {
        const timer = setTimeout(() => (waiting.delete(look), no(new Error(`salon : rien reçu pour « ${what} »`))), 10000);
        const look = () => {
          const i = box.findIndex(fits);
          if (i < 0) return;
          clearTimeout(timer);
          waiting.delete(look);
          ok(box.splice(0, i + 1).at(-1)); // les plus anciens ne disent plus l'état du salon
        };
        waiting.add(look);
        look();
      }),
  };
}

// Un joueur : `first` est la réponse du serveur à son entrée (welcome, ou err avec sa raison).
const TRANSPORTS = {
  async WebSocket(name, code) {
    const { put, next } = mailbox();
    const at = new URL("api/ws", url);
    at.protocol = at.protocol.replace("http", "ws");
    const ws = new WebSocket(at);
    ws.onmessage = (e) => put(JSON.parse(e.data));
    const closed = new Promise((done) => (ws.onclose = done));
    await new Promise((ok, no) => {
      ws.onopen = ok;
      ws.onerror = () => no(new Error("WebSocket refusé"));
    });
    ws.send(JSON.stringify(hello(name, code)));
    const first = await next((m) => m.t === "welcome" || m.t === "err", "entrée");
    return { first, next, closed, send: async (m) => ws.send(JSON.stringify(m)) };
  },
  async "SSE + POST"(name, code) {
    const { put, next } = mailbox();
    const res = await post("api/open", hello(name, code));
    const { m, k, ticket } = await res.json();
    if (!res.ok) return { first: { t: "err", k } };
    const stream = await get(`api/sse?k=${ticket}`, { signal: AbortSignal.timeout(60000) });
    assert.equal(stream.status, 200);
    assert.match(stream.headers.get("content-type"), /^text\/event-stream/);
    const closed = (async () => {
      let text = "";
      for await (const part of stream.body.pipeThrough(new TextDecoderStream())) {
        const events = (text + part).split("\n\n");
        text = events.pop();
        for (const e of events) if (e.startsWith("data: ")) put(JSON.parse(e.slice(6)));
      }
    })();
    closed.catch(() => {}); // une coupure se voit au message attendu qui n'arrive pas
    const send = async (msg) => assert.equal((await post("api/send", { token: m.token, m: [msg] })).status, 204);
    return { first: m, next, closed, send };
  },
};

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const players = new Set();
async function enter(how, name, code) {
  const p = await TRANSPORTS[how](name, code);
  if (p.first.t === "welcome") players.add(p);
  return p;
}
async function leave(p) {
  players.delete(p);
  await p.send({ t: "bye" });
  await Promise.race([p.closed, sleep(5000).then(() => assert.fail("départ : le serveur n'a pas fermé la liaison"))]);
}
// L'état du salon (« S ») liste ses joueurs : on n'y cherche que les pseudos, le reste appartient au jeu.
const sees = (p, ...names) => p.next((m) => m.t === "S" && m.P.length === names.length && names.every((n) => JSON.stringify(m.P).includes(`"${n}"`)), `joueurs ${names.join(" et ")}`);

const rooms = [];
try {
  for (const how of Object.keys(TRANSPORTS)) {
    const anna = await enter(how, "Essai A");
    assert.equal(anna.first.t, "welcome", `${how} : ${JSON.stringify(anna.first)}`);
    const { code } = anna.first;
    assert.match(code, /^[A-Z]{4}$/);
    const boris = await enter(how, "Essai B", code);
    assert.deepEqual([boris.first.t, boris.first.code], ["welcome", code], `${how} : entrée avec le code`);
    await Promise.all([sees(anna, "Essai A", "Essai B"), sees(boris, "Essai A", "Essai B")]);
    const lost = await enter(how, "Essai C", code === "AAAA" ? "BBBB" : "AAAA");
    assert.deepEqual([lost.first.t, lost.first.k], ["err", "code"], `${how} : mauvais code refusé`);
    await leave(boris);
    await sees(anna, "Essai A");
    await leave(anna);
    await sleep(2000); // un salon vide disparaît en une seconde
    assert.equal((await enter(how, "Essai D", code)).first.k, "code", `${how} : le salon ${code} existe encore`);
    rooms.push(`${code} (${how})`);
  }
} finally {
  await Promise.allSettled([...players].map(leave)); // essai raté : rien ne reste sur le serveur
}

console.log(`smoke : ${url} répond, ${files.length} fichiers, salons à deux ${rooms.join(" et ")}, rien laissé derrière.`);
process.exit(0); // une liaison d'essai encore ouverte retiendrait Node
