import { maskEmail } from "@/lib/ascendrya/mask";
import type { MailMessage, Mailer } from "./types";

/** Dev et test : écrit le message dans la console, SANS l'adresse complète du destinataire (masquée). */
export class ConsoleMailer implements Mailer {
  constructor(private readonly log: (line: string) => void = (l) => console.log(l)) {}
  async send(message: MailMessage): Promise<void> {
    this.log(`[mail] à ${maskEmail(message.to)} — ${message.subject}\n${message.text}`);
  }
}
