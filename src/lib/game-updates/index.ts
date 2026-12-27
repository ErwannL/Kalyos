/**
 * Vraies versions des jeux, gardées en mémoire (aucune table : rien à migrer, et GitHub reste la source).
 * - valeur fraîche : rendue telle quelle ; valeur ancienne : rendue tout de suite et relue en arrière-plan ;
 * - première demande : on attend GitHub, `waitMs` au plus ;
 * - GitHub injoignable : la dernière valeur connue reste, sinon le jeu manque dans le résultat. Ne lève jamais.
 */
import type { FetchLike } from "@/lib/github/client";
import { githubApiBase } from "@/lib/github/api-base";
import { loadUpdate, type GameUpdate, type LoadedUpdate } from "./github";
import { UPDATE_SOURCES, type UpdateSource } from "./sources";

export { sameVersion, type GameUpdate, type VersionNote } from "./github";
export { UPDATE_SOURCES } from "./sources";

export interface GameUpdatesOptions {
  sources?: Readonly<Record<string, UpdateSource>>;
  fetch?: FetchLike;
  /** Lus à chaque chargement, pas à l'import. */
  base?: () => string;
  token?: () => string | null;
  now?: () => number;
  ttlMs?: number;
  /** Délai avant de réessayer après un échec. */
  retryMs?: number;
  waitMs?: number;
}

interface Entry {
  value: LoadedUpdate | null;
  /** Avant cette date, on ne relit pas. */
  freshUntil: number;
  loading: Promise<void> | null;
}

/** Sans jeton, l'API GitHub accorde 60 appels par heure. Une relecture en prend un par dossier ou fichier suivi, soit une quinzaine par heure. */
const TTL_MS = 30 * 60_000;
const RETRY_MS = 5 * 60_000;
const WAIT_MS = 5_000;

export function createGameUpdates(opts: GameUpdatesOptions = {}) {
  const sources = opts.sources ?? UPDATE_SOURCES;
  const now = opts.now ?? Date.now;
  const entries = new Map<string, Entry>();

  function refresh(slug: string, source: UpdateSource, entry: Entry): Promise<void> {
    entry.loading ??= (async () => {
      try {
        const gh = {
          fetch: opts.fetch ?? ((input: string, init?: RequestInit) => fetch(input, init)),
          base: (opts.base ?? githubApiBase)(),
          token: opts.token ? opts.token() : process.env.GITHUB_TOKEN?.trim() || null,
          timeoutMs: 10_000,
        };
        entry.value = await loadUpdate(gh, source, entry.value);
        entry.freshUntil = now() + (opts.ttlMs ?? TTL_MS);
      } catch (e) {
        entry.freshUntil = now() + (opts.retryMs ?? RETRY_MS);
        console.warn(`[versions] ${slug} : ${e instanceof Error ? e.message : "échec"}`);
      } finally {
        entry.loading = null;
      }
    })();
    return entry.loading;
  }

  /** Dernière mise à jour connue de chaque jeu demandé. Un jeu sans source ou jamais lu manque dans le résultat. */
  async function getGameUpdates(slugs: readonly string[]): Promise<Map<string, GameUpdate>> {
    const pending: Promise<void>[] = [];
    for (const slug of new Set(slugs)) {
      const source = Object.hasOwn(sources, slug) ? sources[slug] : undefined;
      if (!source) continue;
      let entry = entries.get(slug);
      if (!entry) entries.set(slug, (entry = { value: null, freshUntil: 0, loading: null }));
      if (now() < entry.freshUntil) continue;
      const loading = refresh(slug, source, entry);
      if (!entry.value) pending.push(loading);
    }
    if (pending.length > 0) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timeout = new Promise<void>((resolve) => {
        timer = setTimeout(resolve, opts.waitMs ?? WAIT_MS);
      });
      await Promise.race([Promise.all(pending), timeout]);
      clearTimeout(timer);
    }
    const out = new Map<string, GameUpdate>();
    for (const slug of slugs) {
      const value = entries.get(slug)?.value;
      if (value) out.set(slug, { version: value.version, publishedAt: value.publishedAt, history: value.history });
    }
    return out;
  }

  return { getGameUpdates };
}

export const { getGameUpdates } = createGameUpdates();
