import { z } from "zod";
import { githubApiBase } from "@/lib/github/api-base";
import type { FetchLike } from "@/lib/github/client";

export type GithubProfileErrorCode = "not_found" | "not_a_user" | "rate_limited" | "unavailable" | "invalid_response";

export class GithubProfileError extends Error {
  constructor(
    readonly code: GithubProfileErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "GithubProfileError";
  }
}

const profileSchema = z.object({ login: z.string().min(1), type: z.string(), html_url: z.string().url() });

export type VerifiedGithubProfile = { login: string; htmlUrl: string };

/** Vérifie qu'un profil GitHub personnel existe (GET /users/:login) et renvoie le login à la casse canonique. */
export async function verifyGithubProfile(
  login: string,
  opts: { fetch?: FetchLike; token?: string | null; apiUrl?: string; timeoutMs?: number } = {},
): Promise<VerifiedGithubProfile> {
  const doFetch = opts.fetch ?? fetch;
  const base = (opts.apiUrl ?? githubApiBase()).replace(/\/+$/, "");
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "kalyos-site",
  };
  const token = opts.token === undefined ? process.env.GITHUB_TOKEN : opts.token;
  if (token) headers.Authorization = `Bearer ${token}`;
  let res: Response;
  try {
    res = await doFetch(`${base}/users/${encodeURIComponent(login)}`, {
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(opts.timeoutMs ?? 10_000),
    });
  } catch {
    throw new GithubProfileError("unavailable", "GitHub injoignable (réseau ou délai dépassé).");
  }
  if (res.status === 404) throw new GithubProfileError("not_found", "Profil GitHub introuvable.");
  const limited = res.headers.get("x-ratelimit-remaining") === "0" || res.headers.get("retry-after") !== null;
  if (res.status === 429 || (res.status === 403 && limited))
    throw new GithubProfileError("rate_limited", "Limite de l'API GitHub atteinte, réessayez plus tard.");
  if (!res.ok) throw new GithubProfileError("unavailable", `GitHub a répondu ${res.status}.`);
  let json: unknown;
  try {
    json = await res.json();
  } catch {
    throw new GithubProfileError("invalid_response", "Réponse GitHub illisible.");
  }
  const parsed = profileSchema.safeParse(json);
  if (!parsed.success) throw new GithubProfileError("invalid_response", "Réponse GitHub inattendue.");
  if (parsed.data.type !== "User") throw new GithubProfileError("not_a_user", "Ce n'est pas un profil personnel.");
  return { login: parsed.data.login, htmlUrl: parsed.data.html_url };
}
