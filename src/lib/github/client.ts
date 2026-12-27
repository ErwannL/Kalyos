import { DEFAULT_GITHUB_API } from "./api-base";
import { githubReleaseListSchema, toReleaseValues, type ReleaseValues } from "./schemas";
import { isValidRepo } from "./repo";

export type GithubImportErrorCode = "invalid_repo" | "not_found" | "rate_limited" | "forbidden" | "unavailable" | "invalid_response";

export class GithubImportError extends Error {
  constructor(
    readonly code: GithubImportErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "GithubImportError";
  }
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** Récupère les 20 dernières releases publiées d'un repo (brouillons ignorés), validées par zod. */
export async function fetchPublishedReleases(
  repo: string,
  opts: { fetch?: FetchLike; token?: string | null; timeoutMs?: number; base?: string } = {},
): Promise<ReleaseValues[]> {
  if (!isValidRepo(repo)) throw new GithubImportError("invalid_repo", "Repo GitHub invalide.");
  const doFetch = opts.fetch ?? fetch;
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "kalyos-site",
  };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  let res: Response;
  try {
    res = await doFetch(`${opts.base ?? DEFAULT_GITHUB_API}/repos/${repo}/releases?per_page=20`, {
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(opts.timeoutMs ?? 10_000),
    });
  } catch {
    throw new GithubImportError("unavailable", "GitHub injoignable (réseau ou délai dépassé).");
  }
  if (res.status === 404) throw new GithubImportError("not_found", "Repo introuvable ou privé.");
  const limited = res.headers.get("x-ratelimit-remaining") === "0" || res.headers.get("retry-after") !== null;
  if (res.status === 429 || (res.status === 403 && limited)) throw new GithubImportError("rate_limited", "Limite de l'API GitHub atteinte, réessayez plus tard.");
  if (res.status === 403)
    throw new GithubImportError("forbidden", "Accès au dépôt refusé par GitHub (repo privé ou jeton sans droit).");
  if (!res.ok) throw new GithubImportError("unavailable", `GitHub a répondu ${res.status}.`);
  let json: unknown;
  try {
    json = await res.json();
  } catch {
    throw new GithubImportError("invalid_response", "Réponse GitHub illisible.");
  }
  const parsed = githubReleaseListSchema.safeParse(json);
  if (!parsed.success) throw new GithubImportError("invalid_response", "Réponse GitHub inattendue.");
  return parsed.data.map(toReleaseValues).filter((v): v is ReleaseValues => v !== null);
}
