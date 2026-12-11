import { z } from "zod";

/** Règle GitHub : 1 à 39 caractères, alphanumériques et tirets simples, ni tiret au début ni à la fin. */
const LOGIN_RE = /^(?!-)(?!.*--)[A-Za-z0-9-]{1,39}(?<!-)$/;

export const GITHUB_LOGIN_ERROR = "Identifiant GitHub invalide.";

/** Accepte « login », « @login » et « https://github.com/login » (avec ou sans slash final) ; vide donne null. */
export const githubUsernameSchema = z
  .string()
  .transform((s) => s.trim())
  .transform((s) => {
    if (s === "") return null;
    const url = /^https?:\/\/(?:www\.)?github\.com\/([^/?#\s]+)\/?$/i.exec(s);
    if (url) return url[1]!;
    return s.startsWith("@") ? s.slice(1) : s;
  })
  .pipe(
    z.union([
      z.null(),
      z.string().regex(LOGIN_RE, GITHUB_LOGIN_ERROR),
    ]),
  );

export type GithubUsernameInput = z.input<typeof githubUsernameSchema>;
