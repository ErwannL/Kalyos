import { createHostedPage } from "./index";

const PAGE_AKAN = "https://axolot691.github.io/nordlys-jeu/";

/** `NORDLYS_PAGE_URL` est réservée aux tests (faux serveur e2e) ; toute valeur illisible retombe sur la page d'Akan. */
export function nordlysSource(env: Record<string, string | undefined> = process.env): string {
  const raw = env.NORDLYS_PAGE_URL?.trim();
  return raw && /^https?:\/\/[^\s/]+\/(.*\/)?$/.test(raw) ? raw : PAGE_AKAN;
}

export const serveNordlys = createHostedPage({ path: "/nordlys", source: nordlysSource() });
