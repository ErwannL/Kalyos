/**
 * Page d'un jeu publiée par son auteur sur GitHub Pages, affichée à l'adresse de Kalyos (`/nordlys`) : le joueur reste chez nous,
 * et la page suit d'elle-même les nouvelles versions du jeu. Les téléchargements partent de la Release GitHub de l'auteur.
 *
 * Le contenu vient d'un dépôt extérieur et partage l'adresse de l'admin : il est servi sans aucun script, formulaire ni cadre
 * (HOSTED_PAGE_CSP), et seuls les types de fichiers de FILE_TYPES passent.
 */
import type { FetchLike } from "@/lib/github/client";

export type HostedPage = {
  /** Adresse chez nous, sans barre finale (`/nordlys`). */
  path: string;
  /** Adresse de l'auteur, avec barre finale. */
  source: string;
};

export const HOSTED_PAGE_CSP =
  "default-src 'none'; img-src 'self'; style-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

/** Adresses affichées ainsi : src/proxy.ts y pose HOSTED_PAGE_CSP au lieu de la CSP du site, qui l'emporterait sur celle de la route. */
const HOSTED_PATHS = ["/nordlys"];
export const isHostedPath = (path: string): boolean => HOSTED_PATHS.some((p) => path === p || path.startsWith(`${p}/`));

const FILE_TYPES = new Map([
  ["css", "text/css; charset=utf-8"],
  ["txt", "text/plain; charset=utf-8"],
  ["jpg", "image/jpeg"],
  ["jpeg", "image/jpeg"],
  ["png", "image/png"],
  ["webp", "image/webp"],
]);
const SEGMENT = /^[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+)*$/;
const FRESH_MS = 5 * 60_000;
const TIMEOUT_MS = 8_000;
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_ENTRIES = 60;

/** `null` : fichier absent chez l'auteur. */
type Entry = { body: Uint8Array<ArrayBuffer> | null; at: number };

/** Liens relatifs de la page (`style.css`) : sans barre finale dans notre adresse, le navigateur les chercherait à la racine. */
export function anchorRelativeLinks(html: string, path: string): string {
  return html.replace(/(\s(?:href|src)=")(?![a-z][a-z0-9+.-]*:|[/#?"])(?:\.\/)?/gi, `$1${path}/`);
}

export function createHostedPage(page: HostedPage, opts: { fetch?: FetchLike; now?: () => number } = {}) {
  const now = opts.now ?? Date.now;
  const cache = new Map<string, Entry>();
  const pending = new Map<string, Promise<Entry>>();

  async function download(file: string): Promise<Entry> {
    const res = await (opts.fetch ?? fetch)(page.source + file, {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { "User-Agent": "kalyos-site" },
    });
    if (res.status === 404 && file !== "") return { body: null, at: now() };
    if (!res.ok) throw new Error(`${page.source}${file} : ${res.status}`);
    if (Number(res.headers.get("content-length") ?? 0) > MAX_BYTES) throw new Error(`${page.source}${file} : trop lourd`);
    const body = new Uint8Array(await res.arrayBuffer());
    if (body.length > MAX_BYTES) throw new Error(`${page.source}${file} : trop lourd`);
    return { body, at: now() };
  }

  /** Copie en mémoire, redemandée au bout de 5 minutes. GitHub injoignable : la dernière copie reste servie. */
  async function read(file: string): Promise<Entry> {
    const known = cache.get(file);
    if (known && now() - known.at < FRESH_MS) return known;
    let job = pending.get(file);
    if (!job) {
      job = download(file).finally(() => pending.delete(file));
      pending.set(file, job);
    }
    try {
      const entry = await job;
      cache.delete(file); // remis à la fin : le premier de la liste est le plus ancien
      cache.set(file, entry);
      if (cache.size > MAX_ENTRIES) cache.delete([...cache.keys()].find((k) => k !== "")!);
      return entry;
    } catch (e) {
      if (!known) throw e;
      console.warn("[page hébergée] copie précédente gardée :", e instanceof Error ? e.message : e);
      known.at = now() - FRESH_MS + 30_000; // nouvel essai dans 30 s, pas à chaque visite
      return known;
    }
  }

  // Toute réponse passe par ici, erreurs et renvoi compris : aucune ne part sans HOSTED_PAGE_CSP.
  const reply = (status: number, body: BodyInit | null, headers: Record<string, string>) =>
    new Response(body, { status, headers: { ...headers, "Content-Security-Policy": HOSTED_PAGE_CSP, "X-Content-Type-Options": "nosniff" } });
  const error = (status: number, message: string) =>
    reply(status, message, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });

  return async function serve(segments: readonly string[] = []): Promise<Response> {
    const file = segments.join("/");
    if (file === "") {
      try {
        const { body } = await read("");
        return reply(200, anchorRelativeLinks(new TextDecoder().decode(body!), page.path), { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" });
      } catch (e) {
        // Jamais encore lue et GitHub injoignable depuis le serveur : la page de l'auteur plutôt qu'une erreur.
        console.warn("[page hébergée] page indisponible :", e instanceof Error ? e.message : e);
        return reply(302, null, { Location: page.source, "Cache-Control": "no-store" });
      }
    }
    const type = FILE_TYPES.get(file.split(".").pop()!.toLowerCase());
    if (!type || segments.length > 4 || file.length > 120 || !segments.every((s) => SEGMENT.test(s))) return error(404, "Introuvable");
    try {
      const { body } = await read(file);
      return body ? reply(200, body, { "Content-Type": type, "Cache-Control": "public, max-age=300" }) : error(404, "Introuvable");
    } catch (e) {
      console.warn("[page hébergée] fichier indisponible :", e instanceof Error ? e.message : e);
      return error(502, "Indisponible");
    }
  };
}
