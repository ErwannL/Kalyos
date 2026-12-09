// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { subscriptions } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import { confirmationEmail } from "./emails";
import type { MailMessage } from "./mailer";
import { listSubscriptions } from "./queries";
import { subscribe } from "./service";

vi.mock("server-only", () => ({}));

type TestDb = Awaited<ReturnType<typeof createTestDb>>;
let db: TestDb;
let sent: MailMessage[];
const NOW = new Date("2026-12-10T12:00:00.000Z");
const ctx = (over: Partial<Parameters<typeof subscribe>[2]> = {}) => ({
  ip: null,
  mailer: { send: async (m: MailMessage) => void sent.push(m) },
  baseUrl: "https://k.test",
  now: NOW,
  ...over,
});

beforeEach(async () => {
  db = await createTestDb();
  sent = [];
});

describe("e-mails transactionnels dans la langue de l'abonnement (carte 273, lot 2)", () => {
  it("français par défaut", () => {
    const m = confirmationEmail({ base: "https://k.test", confirmToken: "a", unsubscribeToken: "b" });
    expect(m.subject).toBe("Confirmez votre inscription à la newsletter Kalyos");
    expect(m.text).toContain("Bonjour,");
    expect(m.text).toContain("L'équipe Kalyos");
  });

  it("e-mail anglais : objet, corps et signature, avec les mêmes liens", () => {
    const fr = confirmationEmail({ base: "https://k.test", confirmToken: "ctok", unsubscribeToken: "utok" });
    const en = confirmationEmail({ base: "https://k.test", confirmToken: "ctok", unsubscribeToken: "utok", lang: "en" });
    expect(en.subject).toBe("Confirm your subscription to the Kalyos newsletter");
    expect(en.text).toContain("Hello,");
    expect(en.text).toContain("The Kalyos team");
    expect(en.text).toContain("valid for 7 days");
    expect(en.text).not.toMatch(/Bonjour|Se désinscrire|L'équipe/);
    // Recette #285 : les liens d'un e-mail anglais mènent aux pages /en (confirmation et désinscription dans la langue de l'abonné).
    expect(en.text).toContain("https://k.test/en/abonnement/confirmer?token=ctok");
    expect(en.text).toContain("https://k.test/en/abonnement/desinscrire?token=utok");
    expect(en.text).toContain("https://k.test/en/confidentialite");
    expect(confirmationEmail({ base: "https://k.test", confirmToken: "c", unsubscribeToken: "u" }).text).toContain("https://k.test/confidentialite");
    expect(fr.text).toContain("https://k.test/abonnement/confirmer?token=ctok");
    expect(fr.text).toContain("https://k.test/abonnement/desinscrire?token=utok");
    expect(en.text).not.toMatch(/k\.test\/abonnement/);
    expect(fr.text).toContain("https://k.test/confidentialite");
    expect(en.text).not.toMatch(/k\.test\/confidentialite/);
    // Les en-têtes List-Unsubscribe ne dépendent pas de la langue.
    expect(en.headers).toEqual(fr.headers);
    expect(en.text).not.toMatch(/@/);
  });

  it("préinscription à un jeu en anglais : le nom du jeu reste tel quel", () => {
    const en = confirmationEmail({ base: "https://k.test", confirmToken: "a", unsubscribeToken: "b", gameName: "Projet 5", lang: "en" });
    expect(en.subject).toBe("Confirm your pre-registration for Projet 5");
    expect(en.text).toContain('your pre-registration for "Projet 5"');
  });

  it("l'inscription enregistre la langue et l'e-mail part dans cette langue", async () => {
    await subscribe(db, { email: "jane@example.com", consent: "on" }, ctx({ lang: "en" }));
    expect(sent).toHaveLength(1);
    expect(sent[0]!.subject).toBe("Confirm your subscription to the Kalyos newsletter");
    const [row] = await db.select().from(subscriptions);
    expect(row?.locale).toBe("en");
    expect((await listSubscriptions(db, { page: 1 })).items[0]?.locale).toBe("en");
  });

  it("sans langue précisée : français, enregistré « fr »", async () => {
    await subscribe(db, { email: "jean@exemple.fr", consent: "on" }, ctx());
    expect(sent[0]!.subject).toBe("Confirmez votre inscription à la newsletter Kalyos");
    expect((await db.select().from(subscriptions))[0]?.locale).toBe("fr");
  });

  it("un nouvel envoi dans l'autre langue met à jour la langue de la ligne en attente", async () => {
    await subscribe(db, { email: "x@exemple.fr", consent: "on" }, ctx());
    await subscribe(db, { email: "x@exemple.fr", consent: "on" }, ctx({ lang: "en" }));
    const rows = await db.select().from(subscriptions);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.locale).toBe("en");
    expect(sent.map((m) => m.subject)).toEqual(["Confirmez votre inscription à la newsletter Kalyos", "Confirm your subscription to the Kalyos newsletter"]);
  });

  it("migration : les lignes existantes (sans langue) valent « fr »", async () => {
    await db.$client.execute(
      "INSERT INTO subscriptions (id, email, consent_text_version, consent_at, confirm_token_hash, unsubscribe_token_hash, source, created_at) VALUES ('old','a@b.fr','v',1,'c','u','accueil',1)",
    );
    expect((await db.select().from(subscriptions))[0]?.locale).toBe("fr");
  });
});
