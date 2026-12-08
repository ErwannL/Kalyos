import "server-only";
import { z } from "zod";

export type AscendryaErrorCode =
  | "not_configured"
  | "invalid_credentials"
  | "must_change_password"
  | "rate_limited"
  | "unavailable"
  | "invalid_response";

export class AscendryaError extends Error {
  constructor(
    readonly code: AscendryaErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "AscendryaError";
  }
}

const loginSchema = z.object({ token: z.string().min(1), mustChange: z.boolean().optional() });

const statsSchema = z.object({
  accounts: z.number(),
  active24h: z.number(),
  active7d: z.number(),
  new7d: z.number(),
  preregistrations: z.number(),
  preregistrations7d: z.number(),
});
export type AscendryaStats = z.infer<typeof statsSchema>;

export const PREREG_LANGS = ["fr", "en", "unknown"] as const;
export type PreregLang = (typeof PREREG_LANGS)[number];

const preregSchema = z.object({
  total: z.number(),
  matching: z.number(),
  byLang: z.object({ fr: z.number(), en: z.number(), unknown: z.number() }),
  items: z.array(
    z.object({
      email: z.string(),
      consentVersion: z.string().nullish(),
      consentAt: z.union([z.string(), z.number()]).nullish(),
      lang: z.string().nullish(),
    }),
  ),
});
export type AscendryaPreregistrations = z.infer<typeof preregSchema>;

export type AscendryaConfig = { baseUrl: string; username: string; password: string };

export function readConfig(env: Record<string, string | undefined> = process.env): AscendryaConfig | null {
  const username = env.ASCENDRYA_ADMIN_USERNAME?.trim();
  const password = env.ASCENDRYA_ADMIN_PASSWORD;
  if (!username || !password) return null;
  const baseUrl = (env.ASCENDRYA_API_URL?.trim() || "https://ascendrya.com").replace(/\/+$/, "");
  return { baseUrl, username, password };
}

export type AscendryaClientOptions = {
  config?: AscendryaConfig | null;
  fetch?: typeof fetch;
  timeoutMs?: number;
};

export function createAscendryaClient(options: AscendryaClientOptions = {}) {
  const doFetch = options.fetch ?? fetch;
  const timeoutMs = options.timeoutMs ?? 8000;
  let token: string | null = null;

  function config(): AscendryaConfig {
    const c = options.config === undefined ? readConfig() : options.config;
    if (!c) throw new AscendryaError("not_configured", "Ascendrya n'est pas configuré.");
    return c;
  }

  async function send(url: string, init: RequestInit): Promise<Response> {
    try {
      return await doFetch(url, { ...init, cache: "no-store", signal: AbortSignal.timeout(timeoutMs) });
    } catch {
      throw new AscendryaError("unavailable", "Ascendrya est injoignable.");
    }
  }

  async function parse<T>(res: Response, schema: z.ZodType<T>): Promise<T> {
    try {
      return schema.parse(await res.json());
    } catch {
      throw new AscendryaError("invalid_response", "Réponse inattendue d'Ascendrya.");
    }
  }

  function mapStatus(res: Response): never {
    if (res.status === 429) throw new AscendryaError("rate_limited", "Trop de tentatives côté Ascendrya.");
    if (res.status === 401) throw new AscendryaError("invalid_credentials", "Identifiants Ascendrya refusés.");
    throw new AscendryaError("unavailable", `Ascendrya a répondu ${res.status}.`);
  }

  async function login(): Promise<string> {
    const c = config();
    const res = await send(`${c.baseUrl}/api/admin/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: c.username, password: c.password }),
    });
    if (!res.ok) mapStatus(res);
    const data = await parse(res, loginSchema);
    if (data.mustChange) {
      throw new AscendryaError(
        "must_change_password",
        "Le compte Ascendrya doit changer son mot de passe depuis l'admin d'Ascendrya.",
      );
    }
    token = data.token;
    return data.token;
  }

  async function authed<T>(path: string, schema: z.ZodType<T>): Promise<T> {
    const c = config();
    for (let attempt = 0; attempt < 2; attempt++) {
      const t = token ?? (await login());
      const res = await send(`${c.baseUrl}${path}`, { headers: { authorization: `Bearer ${t}` } });
      if (res.status === 401 && attempt === 0) {
        token = null; // session expirée ou serveur redémarré : une reconnexion
        continue;
      }
      if (res.status === 403) {
        token = null;
        throw new AscendryaError("must_change_password", "Le compte Ascendrya doit changer son mot de passe.");
      }
      if (!res.ok) mapStatus(res);
      return parse(res, schema);
    }
    throw new AscendryaError("invalid_credentials", "Identifiants Ascendrya refusés.");
  }

  return {
    stats: () => authed("/api/admin/stats", statsSchema),
    preregistrations: (opts: { limit?: number; offset?: number; lang?: PreregLang } = {}) => {
      const q = new URLSearchParams();
      if (opts.limit !== undefined) q.set("limit", String(opts.limit));
      if (opts.offset !== undefined) q.set("offset", String(opts.offset));
      if (opts.lang) q.set("lang", opts.lang);
      return authed(`/api/admin/preregistrations?${q}`, preregSchema);
    },
  };
}

export type AscendryaClient = ReturnType<typeof createAscendryaClient>;

let shared: AscendryaClient | null = null;
/** Client partagé du processus (le jeton y reste en mémoire). */
export function getAscendryaClient(): AscendryaClient {
  return (shared ??= createAscendryaClient());
}
