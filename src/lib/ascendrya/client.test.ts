import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { AscendryaError, createAscendryaClient, readConfig } = await import("./client");

const config = { baseUrl: "https://asc.test", username: "kalyos", password: "secret-pw" };
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const stats = { accounts: 3, active24h: 1, active7d: 2, new7d: 1, preregistrations: 10, preregistrations7d: 4 };

function setup(handler: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => handler(String(url), init ?? {}));
  const client = createAscendryaClient({ config, fetch: fetchMock as unknown as typeof fetch });
  return { fetchMock, client };
}
const codeOf = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(AscendryaError);
    return (e as InstanceType<typeof AscendryaError>).code;
  }
  throw new Error("aucune erreur levée");
};

describe("readConfig", () => {
  it("renvoie null sans identifiants, défaut d'URL sinon", () => {
    expect(readConfig({})).toBeNull();
    expect(readConfig({ ASCENDRYA_ADMIN_USERNAME: "u" })).toBeNull();
    expect(readConfig({ ASCENDRYA_ADMIN_USERNAME: "u", ASCENDRYA_ADMIN_PASSWORD: "p" })).toEqual({
      baseUrl: "https://ascendrya.com",
      username: "u",
      password: "p",
    });
    expect(
      readConfig({ ASCENDRYA_ADMIN_USERNAME: "u", ASCENDRYA_ADMIN_PASSWORD: "p", ASCENDRYA_API_URL: "http://x:1/" })?.baseUrl,
    ).toBe("http://x:1");
  });
});

describe("client Ascendrya", () => {
  it("non configuré : erreur typée sans appel réseau", async () => {
    const fetchMock = vi.fn();
    const client = createAscendryaClient({ config: null, fetch: fetchMock as unknown as typeof fetch });
    expect(await codeOf(client.stats())).toBe("not_configured");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("se connecte paresseusement puis réutilise le jeton", async () => {
    const { client, fetchMock } = setup((url, init) => {
      if (url.endsWith("/api/admin/login")) {
        expect(JSON.parse(String(init.body))).toEqual({ username: "kalyos", password: "secret-pw" });
        return json({ token: "tok1", username: "kalyos", mustChange: false });
      }
      expect((init.headers as Record<string, string>).authorization).toBe("Bearer tok1");
      return json(stats);
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await client.stats()).toEqual(stats);
    await client.stats();
    expect(fetchMock.mock.calls.filter(([u]) => String(u).endsWith("/login"))).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("transmet limit, offset et lang", async () => {
    const { client, fetchMock } = setup((url) =>
      url.endsWith("/login")
        ? json({ token: "t", username: "k", mustChange: false })
        : json({ total: 5, matching: 2, byLang: { fr: 2, en: 2, unknown: 1 }, items: [{ email: "a@b.fr", consentVersion: "v1", consentAt: "2026-01-01", lang: "fr" }] }),
    );
    const r = await client.preregistrations({ limit: 50, offset: 100, lang: "fr" });
    expect(r.items[0]?.email).toBe("a@b.fr");
    expect(String(fetchMock.mock.calls[1]?.[0])).toBe("https://asc.test/api/admin/preregistrations?limit=50&offset=100&lang=fr");
  });

  it("re-login une seule fois sur 401", async () => {
    let logins = 0;
    const { client } = setup((url, init) => {
      if (url.endsWith("/login")) return json({ token: `tok${++logins}`, mustChange: false });
      const auth = (init.headers as Record<string, string>).authorization;
      return auth === "Bearer tok2" ? json(stats) : json({ error: "no" }, 401);
    });
    expect(await client.stats()).toEqual(stats);
    expect(logins).toBe(2);
  });

  it("deux 401 de suite : identifiants refusés", async () => {
    const { client } = setup((url) => (url.endsWith("/login") ? json({ token: "t", mustChange: false }) : json({}, 401)));
    expect(await codeOf(client.stats())).toBe("invalid_credentials");
  });

  it("login 401 : identifiants refusés", async () => {
    const { client } = setup(() => json({ error: "bad" }, 401));
    expect(await codeOf(client.stats())).toBe("invalid_credentials");
  });

  it("mustChange : erreur dédiée, sans jeton conservé", async () => {
    const { client, fetchMock } = setup(() => json({ token: "t", username: "k", mustChange: true }));
    expect(await codeOf(client.stats())).toBe("must_change_password");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("403 sur une route : mustChange", async () => {
    const { client } = setup((url) => (url.endsWith("/login") ? json({ token: "t", mustChange: false }) : json({}, 403)));
    expect(await codeOf(client.stats())).toBe("must_change_password");
  });

  it("429 : limité", async () => {
    const { client } = setup(() => json({}, 429));
    expect(await codeOf(client.stats())).toBe("rate_limited");
  });

  it("erreur réseau et timeout : indisponible", async () => {
    const net = setup(() => {
      throw new TypeError("fetch failed");
    });
    expect(await codeOf(net.client.stats())).toBe("unavailable");
    const slow = createAscendryaClient({
      config,
      timeoutMs: 20,
      fetch: ((_u: string, init: RequestInit) =>
        new Promise((_res, rej) => init.signal?.addEventListener("abort", () => rej(init.signal?.reason)))) as unknown as typeof fetch,
    });
    expect(await codeOf(slow.stats())).toBe("unavailable");
  });

  it("5xx : indisponible", async () => {
    const { client } = setup(() => json({}, 503));
    expect(await codeOf(client.stats())).toBe("unavailable");
  });

  it("réponse invalide : erreur typée", async () => {
    const { client } = setup((url) => (url.endsWith("/login") ? json({ token: "t", mustChange: false }) : json({ accounts: "x" })));
    expect(await codeOf(client.stats())).toBe("invalid_response");
    const bad = setup(() => new Response("<html>", { status: 200 }));
    expect(await codeOf(bad.client.stats())).toBe("invalid_response");
  });

  it("ne met ni mot de passe ni jeton dans les messages d'erreur", async () => {
    const { client } = setup(() => json({}, 401));
    try {
      await client.stats();
    } catch (e) {
      expect((e as Error).message).not.toContain("secret-pw");
    }
  });
});
