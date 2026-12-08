import type { MailMessage, Mailer } from "./types";

const KEY = Symbol.for("kalyos.memoryMailer");
type G = typeof globalThis & { [KEY]?: MailMessage[] };
const store = (): MailMessage[] => ((globalThis as G)[KEY] ??= []);

/** Tests e2e uniquement (MAILER=memory) : garde les derniers messages en mémoire du processus. */
export class MemoryMailer implements Mailer {
  async send(message: MailMessage): Promise<void> {
    const s = store();
    s.push({ ...message });
    if (s.length > 100) s.splice(0, s.length - 100);
  }
}

export const memoryMessages = (): MailMessage[] => [...store()];
export const clearMemoryMessages = () => store().splice(0);
