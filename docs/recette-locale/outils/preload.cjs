/* eslint-disable @typescript-eslint/no-require-imports -- script CommonJS de test, chargé par NODE_OPTIONS=--require */
// Redirige UNIQUEMENT les hôtes de test (Vercel Blob, Discord) vers les serveurs locaux ; tout le reste est inchangé.
// Jamais committé : sert à prouver le code produit sans le modifier, sans quitter la machine.
const { Agent, setGlobalDispatcher } = require(process.env.UNDICI_PATH || "undici");
const MAP = [
  [/\.blob\.vercel-storage\.com$/, "http://127.0.0.1:4010"],
  [/^discord\.com$/, "http://127.0.0.1:4020"],
];
const log = (m) => { try { require("node:fs").appendFileSync(process.env.PRELOAD_LOG || "/dev/null", m + "\n"); } catch {} };
setGlobalDispatcher(new Agent().compose((dispatch) => (opts, handler) => {
  try {
    const o = typeof opts.origin === "string" ? new URL(opts.origin) : opts.origin;
    const hit = MAP.find(([re]) => re.test(o.hostname));
    if (hit) {
      const headers = Array.isArray(opts.headers)
        ? [...opts.headers, "x-orig-host", o.hostname]
        : { ...(opts.headers || {}), "x-orig-host": o.hostname };
      log(`REDIRECT ${opts.method} ${o.origin}${opts.path} -> ${hit[1]}`);
      opts = { ...opts, origin: hit[1], headers };
    }
  } catch (e) { log("preload error " + e); }
  return dispatch(opts, handler);
}));
