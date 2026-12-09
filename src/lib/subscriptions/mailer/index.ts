import { ConsoleMailer } from "./console";
import { MemoryMailer } from "./memory";
import { SmtpMailer } from "./smtp";
import type { Mailer } from "./types";

export type { MailMessage, Mailer } from "./types";

type Env = Record<string, string | undefined>;

/**
 * Choix de l'implémentation :
 * - `MAILER=memory` (e2e) ou `MAILER=console` : forcés ;
 * - sinon `SMTP_URL` + `MAIL_FROM` -> SMTP ;
 * - sinon console hors production, et `null` (non configuré) en production.
 */
export function resolveMailer(env: Env = process.env): Mailer | null {
  // Les modes de test exposent ou perdent les e-mails (liens de confirmation) : refusés en production sauf pour les e2e.
  const testModesAllowed = env.NODE_ENV !== "production" || env.E2E_TEST_ROUTES === "1";
  const forced = testModesAllowed ? env.MAILER?.trim().toLowerCase() : undefined;
  if (forced === "memory") return new MemoryMailer();
  if (forced === "console") return new ConsoleMailer();
  if (env.SMTP_URL && env.MAIL_FROM) return new SmtpMailer(env.SMTP_URL, env.MAIL_FROM);
  return env.NODE_ENV === "production" ? null : new ConsoleMailer();
}

export const isMailerConfigured = (env: Env = process.env): boolean => resolveMailer(env) !== null;
