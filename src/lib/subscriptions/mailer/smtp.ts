import nodemailer, { type Transporter } from "nodemailer";
import type { MailMessage, Mailer } from "./types";

/** SMTP via nodemailer. `SMTP_URL` (smtps://user:pass@hôte:465) est un secret du déploiement. */
export class SmtpMailer implements Mailer {
  private readonly transport: Transporter;
  constructor(
    smtpUrl: string,
    private readonly from: string,
  ) {
    this.transport = nodemailer.createTransport(smtpUrl);
  }
  async send(message: MailMessage): Promise<void> {
    await this.transport.sendMail({ from: this.from, to: message.to, subject: message.subject, text: message.text, headers: message.headers });
  }
}
