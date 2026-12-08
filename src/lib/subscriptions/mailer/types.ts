export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  /** En-têtes supplémentaires (List-Unsubscribe, RFC 8058). */
  headers?: Record<string, string>;
}

export interface Mailer {
  send(message: MailMessage): Promise<void>;
}
