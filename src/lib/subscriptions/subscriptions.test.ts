// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { games, loginAttempts, pages, subscriptions } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import { seedContent } from "@/db/seed";
import { SEED_PAGES } from "@/content/seed-pages";
import { csvCell, toCsv } from "./csv";
import { CONFIRM_TTL_MS, consentText } from "./consent";
import { confirmUrl, confirmationEmail, unsubscribeUrl } from "./emails";
import { resolveMailer, type MailMessage, type Mailer } from "./mailer";
import { ConsoleMailer } from "./mailer/console";
import { SmtpMailer } from "./mailer/smtp";
import { MemoryMailer, clearMemoryMessages, memoryMessages } from "./mailer/memory";
import { confirmedSubscriptionsCsv, deleteSubscription, listSubscriptions, subscriptionCounts } from "./queries";
import { IP_LIMIT, confirmSubscription, purgeExpiredSubscriptions, subscribe, unsubscribe } from "./service";
import { hashToken, isTokenShaped, newToken } from "./tokens";
import { normalizeEmail, subscribeSchema } from "./validation";

vi.mock("server-only", () => ({}));

type TestDb = Awaited<ReturnType<typeof createTestDb>>;
let db: TestDb;
let sent: MailMessage[];
let mailer: Mailer;
const NOW = new Date("2026-12-10T12:00:00.000Z");
const DAY = 86_400_000;
const ctx = (over: Partial<Parameters<typeof subscribe>[2]> = {}) => ({ ip: null, mailer, baseUrl: "https://k.test", now: NOW, ...over });
const input = (over: Record<string, unknown> = {}) => ({ email: "Jean@Exemple.FR ", consent: "on", ...over });
const tokenFrom = (msg: MailMessage, kind: "confirmer" | "desinscrire") =>
  new URL(msg.text.split("\n").find((l) => l.includes(`/abonnement/${kind}`))!).searchParams.get("token")!;

beforeEach(async () => {
  db = await createTestDb();
  sent = [];
  mailer = { send: async (m) => void sent.push(m) };
  await db.insert(games).values([
    { id: "g5", slug: "projet-5", name: "Projet 5", pitch: "p", status: "en-projet", genre: "g", accentColor: "#000000", published: true, updatedAt: NOW },
    { id: "g1", slug: "ascendrya", name: "Ascendrya", pitch: "p", status: "en-cours", genre: "g", accentColor: "#000000", published: true, updatedAt: NOW },
  ]);
});

describe("validation", () => {
  it("normalise l'adresse (trim + minuscules)", () => {
    expect(normalizeEmail("  Jean@Exemple.FR ")).toBe("jean@exemple.fr");
    expect(subscribeSchema.parse(input()).email).toBe("jean@exemple.fr");
  });
  it("refuse une adresse invalide", () => {
    expect(subscribeSchema.safeParse(input({ email: "pas-un-mail" })).success).toBe(false);
    expect(subscribeSchema.safeParse(input({ email: `${"a".repeat(250)}@x.fr` })).success).toBe(false);
  });
  it("le consentement est obligatoire (absent, vide ou autre valeur)", () => {
    for (const consent of [undefined, "", "off", "false", false, null]) {
      expect(subscribeSchema.safeParse(input({ consent })).success).toBe(false);
    }
    expect(subscribeSchema.safeParse(input({ consent: "on" })).success).toBe(true);
  });
  it("le texte de consentement mentionne la finalité, la fréquence et la désinscription", () => {
    const t = consentText("Projet 5");
    expect(t).toMatch(/Projet 5/);
    expect(t).toMatch(/par mois/);
    expect(t).toMatch(/désinscription/);
  });
});

describe("jetons", () => {
  it("aléatoires, 256 bits, hachés en SHA-256", () => {
    const a = newToken();
    expect(a).not.toBe(newToken());
    expect(isTokenShaped(a)).toBe(true);
    expect(isTokenShaped("court")).toBe(false);
    expect(hashToken(a)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken(a)).not.toBe(a);
  });
  it("le jeton n'est jamais stocké en clair, ni l'adresse dans le rate limit", async () => {
    await subscribe(db, input(), ctx({ ip: "1.2.3.4" }));
    const [row] = await db.select().from(subscriptions);
    const ct = tokenFrom(sent[0]!, "confirmer");
    const ut = tokenFrom(sent[0]!, "desinscrire");
    expect(row?.confirmTokenHash).toBe(hashToken(ct));
    expect(row?.unsubscribeTokenHash).toBe(hashToken(ut));
    expect(JSON.stringify(row)).not.toContain(ct);
    const keys = (await db.select().from(loginAttempts)).map((r) => r.key).join(" ");
    expect(keys).not.toContain("jean");
  });
});

describe("inscription", () => {
  it("enregistre une ligne non confirmée et envoie le mail avec liens de confirmation et de désinscription", async () => {
    expect(await subscribe(db, input(), ctx())).toEqual({ status: "ok" });
    const [row] = await db.select().from(subscriptions);
    expect(row).toMatchObject({ email: "jean@exemple.fr", gameId: null, source: "accueil", confirmedAt: null });
    expect(row?.consentTextVersion).toBeTruthy();
    expect(sent).toHaveLength(1);
    expect(sent[0]?.to).toBe("jean@exemple.fr");
    expect(sent[0]?.text).toContain(confirmUrl("https://k.test", tokenFrom(sent[0]!, "confirmer")));
    expect(sent[0]?.text).toContain(unsubscribeUrl("https://k.test", tokenFrom(sent[0]!, "desinscrire")));
    expect(sent[0]?.text).toContain("/confidentialite");
  });
  it("refuse sans consentement, sans rien enregistrer", async () => {
    const r = await subscribe(db, input({ consent: undefined }), ctx());
    expect(r.status).toBe("invalid");
    expect(await db.select().from(subscriptions)).toHaveLength(0);
    expect(sent).toHaveLength(0);
  });
  it("réponse identique que l'adresse existe (en attente ou confirmée) ou non", async () => {
    const fresh = await subscribe(db, input(), ctx());
    const pending = await subscribe(db, input(), ctx());
    const token = tokenFrom(sent.at(-1)!, "confirmer");
    expect(await confirmSubscription(db, token, NOW)).toBe("confirmed");
    const confirmed = await subscribe(db, input(), ctx());
    expect(pending).toEqual(fresh);
    expect(confirmed).toEqual(fresh);
    expect(await db.select().from(subscriptions)).toHaveLength(1);
  });
  it("une adresse déjà confirmée ne reçoit aucun nouveau mail ni jeton", async () => {
    await subscribe(db, input(), ctx());
    await confirmSubscription(db, tokenFrom(sent[0]!, "confirmer"), NOW);
    const [before] = await db.select().from(subscriptions);
    await subscribe(db, input(), ctx());
    expect(sent).toHaveLength(1);
    expect((await db.select().from(subscriptions))[0]).toEqual(before);
  });
  it("une inscription en attente renvoie un nouveau lien et invalide l'ancien", async () => {
    await subscribe(db, input(), ctx());
    await subscribe(db, input(), ctx());
    expect(sent).toHaveLength(2);
    expect(await confirmSubscription(db, tokenFrom(sent[0]!, "confirmer"), NOW)).toBe("invalid");
    expect(await confirmSubscription(db, tokenFrom(sent[1]!, "confirmer"), NOW)).toBe("confirmed");
  });
  it("unicité (email, jeu) : newsletter et jeu coexistent, pas de doublon", async () => {
    await subscribe(db, input(), ctx());
    await subscribe(db, input({ game: "projet-5" }), ctx());
    await subscribe(db, input(), ctx());
    await subscribe(db, input({ game: "projet-5" }), ctx());
    expect(await db.select().from(subscriptions)).toHaveLength(2);
    await expect(
      db.insert(subscriptions).values({ id: "x", email: "jean@exemple.fr", gameId: null, consentTextVersion: "v", consentAt: NOW, confirmTokenHash: "a", unsubscribeTokenHash: "b", source: "accueil", createdAt: NOW }),
    ).rejects.toThrow();
  });
  it("préinscription : seulement un jeu en-projet publié", async () => {
    expect((await subscribe(db, input({ game: "projet-5" }), ctx())).status).toBe("ok");
    expect((await db.select().from(subscriptions))[0]).toMatchObject({ gameId: "g5", source: "jeu" });
    expect(sent[0]?.subject).toContain("Projet 5");
    expect((await subscribe(db, input({ game: "ascendrya" }), ctx())).status).toBe("invalid");
    expect((await subscribe(db, input({ game: "inconnu" }), ctx())).status).toBe("invalid");
    await db.update(games).set({ published: false }).where(eq(games.id, "g5"));
    expect((await subscribe(db, input({ email: "b@x.fr", game: "projet-5" }), ctx())).status).toBe("invalid");
  });
  it("champ piège rempli : faux succès, rien d'enregistré ni d'envoyé", async () => {
    expect(await subscribe(db, input({ website: "http://spam" }), ctx())).toEqual({ status: "ok" });
    expect(await db.select().from(subscriptions)).toHaveLength(0);
    expect(sent).toHaveLength(0);
  });
  it("rate limit par e-mail et par IP", async () => {
    for (let i = 0; i < 3; i++) expect((await subscribe(db, input(), ctx())).status).toBe("ok");
    expect((await subscribe(db, input(), ctx())).status).toBe("rate_limited");
    for (let i = 0; i < IP_LIMIT.max; i++) await subscribe(db, input({ email: `u${i}@x.fr` }), ctx({ ip: "9.9.9.9" }));
    expect((await subscribe(db, input({ email: "autre@x.fr" }), ctx({ ip: "9.9.9.9" }))).status).toBe("rate_limited");
    // Autre IP : pas bloquée.
    expect((await subscribe(db, input({ email: "autre@x.fr" }), ctx({ ip: "8.8.8.8" }))).status).toBe("ok");
  });
  it("sans mailer configuré : inscription enregistrée, pas d'erreur", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect((await subscribe(db, input(), ctx({ mailer: null }))).status).toBe("ok");
    expect(await db.select().from(subscriptions)).toHaveLength(1);
    warn.mockRestore();
  });
  it("un échec d'envoi ne change pas la réponse et ne journalise pas l'adresse", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const failing: Mailer = { send: async () => Promise.reject(new Error("smtp down jean@exemple.fr")) };
    expect(await subscribe(db, input(), ctx({ mailer: failing }))).toEqual({ status: "ok" });
    expect(JSON.stringify(err.mock.calls)).not.toContain("jean@exemple.fr");
    err.mockRestore();
  });
});

describe("confirmation, expiration, désinscription, purge", () => {
  it("confirme avec un jeton valide, idempotent", async () => {
    await subscribe(db, input(), ctx());
    const t = tokenFrom(sent[0]!, "confirmer");
    expect(await confirmSubscription(db, t, NOW)).toBe("confirmed");
    expect(await confirmSubscription(db, t, NOW)).toBe("already");
    expect((await db.select().from(subscriptions))[0]?.confirmedAt).toEqual(NOW);
    expect(await confirmSubscription(db, newToken(), NOW)).toBe("invalid");
  });
  it("le lien expire après 7 jours : refus et suppression de la ligne", async () => {
    await subscribe(db, input(), ctx());
    const t = tokenFrom(sent[0]!, "confirmer");
    expect(await confirmSubscription(db, t, new Date(NOW.getTime() + CONFIRM_TTL_MS - 1000))).toBe("confirmed");
    await db.delete(subscriptions);
    await subscribe(db, input({ email: "b@x.fr" }), ctx());
    const t2 = tokenFrom(sent.at(-1)!, "confirmer");
    expect(await confirmSubscription(db, t2, new Date(NOW.getTime() + CONFIRM_TTL_MS))).toBe("expired");
    expect(await db.select().from(subscriptions)).toHaveLength(0);
  });
  it("désinscription : la ligne est supprimée (en attente ou confirmée)", async () => {
    await subscribe(db, input(), ctx());
    const u = tokenFrom(sent[0]!, "desinscrire");
    expect(await unsubscribe(db, u)).toBe(true);
    expect(await db.select().from(subscriptions)).toHaveLength(0);
    expect(await unsubscribe(db, u)).toBe(false);
    expect(await unsubscribe(db, newToken())).toBe(false);
  });
  it("purge : supprime seulement les non confirmées de plus de 7 jours", async () => {
    const add = (id: string, createdAt: Date, confirmedAt: Date | null) =>
      db.insert(subscriptions).values({ id, email: `${id}@x.fr`, gameId: null, consentTextVersion: "v", consentAt: createdAt, confirmTokenHash: `c${id}`, unsubscribeTokenHash: `u${id}`, source: "accueil", createdAt, confirmedAt });
    await add("vieille", new Date(NOW.getTime() - 8 * DAY), null);
    await add("pile", new Date(NOW.getTime() - 7 * DAY), null);
    await add("recente", new Date(NOW.getTime() - 6 * DAY), null);
    await add("confirmee", new Date(NOW.getTime() - 30 * DAY), new Date(NOW.getTime() - 29 * DAY));
    expect(await purgeExpiredSubscriptions(db, NOW)).toBe(2);
    expect((await db.select().from(subscriptions)).map((r) => r.id).sort()).toEqual(["confirmee", "recente"]);
  });
});

describe("mailers", () => {
  it("ConsoleMailer masque l'adresse complète dans les logs", async () => {
    const lines: string[] = [];
    await new ConsoleMailer((l) => lines.push(l)).send({ to: "jean.dupont@exemple.fr", subject: "S", text: "corps" });
    expect(lines.join("\n")).toContain("j***@exemple.fr");
    expect(lines.join("\n")).not.toContain("jean.dupont");
    expect(lines.join("\n")).not.toContain("jean.dupont@exemple.fr");
  });
  it("le mail de confirmation ne contient pas l'adresse du destinataire", () => {
    const m = confirmationEmail({ base: "https://k.test", confirmToken: "a", unsubscribeToken: "b" });
    expect(m.text).not.toMatch(/@/);
  });
  it("résolution : memory/console forcés, SMTP si configuré, rien en production sinon", () => {
    expect(resolveMailer({ MAILER: "memory" })).toBeInstanceOf(MemoryMailer);
    expect(resolveMailer({ MAILER: "console", NODE_ENV: "production", E2E_TEST_ROUTES: "1" })).toBeInstanceOf(ConsoleMailer);
    // Production réelle : les modes de test sont ignorés (pas de liens de confirmation dans les logs ni en mémoire).
    expect(resolveMailer({ MAILER: "console", NODE_ENV: "production" })).toBeNull();
    expect(resolveMailer({ MAILER: "memory", NODE_ENV: "production", SMTP_URL: "smtp://localhost:2525", MAIL_FROM: "a@b.fr" })).toBeInstanceOf(SmtpMailer);
    expect(resolveMailer({ NODE_ENV: "development" })).toBeInstanceOf(ConsoleMailer);
    expect(resolveMailer({ NODE_ENV: "production" })).toBeNull();
    expect(resolveMailer({ NODE_ENV: "production", SMTP_URL: "smtp://localhost:2525" })).toBeNull(); // MAIL_FROM manquant
    const smtp = resolveMailer({ NODE_ENV: "production", SMTP_URL: "smtp://localhost:2525", MAIL_FROM: "a@b.fr" });
    expect(smtp).not.toBeNull();
    expect(smtp).not.toBeInstanceOf(ConsoleMailer);
  });
  it("MemoryMailer garde les derniers messages", async () => {
    clearMemoryMessages();
    await new MemoryMailer().send({ to: "a@b.fr", subject: "s", text: "t" });
    expect(memoryMessages()).toHaveLength(1);
    clearMemoryMessages();
  });
});

describe("CSV anti-formule et export", () => {
  it("préfixe ' les cellules commençant par = + - @", () => {
    for (const v of ["=1+1", "+33@x.fr", "-2", "@SUM(A1)", "\t=x"]) expect(csvCell(v).replace(/^"/, "")).toMatch(/^'/);
    expect(csvCell("normal@x.fr")).toBe("normal@x.fr");
  });
  it("échappe virgules, guillemets et retours à la ligne", () => {
    expect(csvCell('a,"b"')).toBe('"a,""b"""');
    expect(toCsv(["h"], [["=cmd"]])).toBe("h\r\n'=cmd\r\n");
  });
  it("l'export ne contient que les confirmés, avec protection des formules", async () => {
    const add = (id: string, email: string, confirmedAt: Date | null) =>
      db.insert(subscriptions).values({ id, email, gameId: id === "b" ? "g5" : null, consentTextVersion: "v", consentAt: NOW, confirmTokenHash: `c${id}`, unsubscribeTokenHash: `u${id}`, source: "accueil", createdAt: NOW, confirmedAt });
    await add("a", "ok@x.fr", NOW);
    await add("b", "+plus@x.fr", NOW);
    await add("c", "attente@x.fr", null);
    const csv = await confirmedSubscriptionsCsv(db);
    expect(csv).toContain("ok@x.fr");
    expect(csv).toContain("'+plus@x.fr");
    expect(csv).toContain("Projet 5");
    expect(csv).not.toContain("attente@x.fr");
  });
});

describe("comptes et liste", () => {
  it("compte confirmés et en attente par liste, liste paginée filtrable, suppression", async () => {
    await subscribe(db, input({ email: "a@x.fr" }), ctx());
    await subscribe(db, input({ email: "b@x.fr" }), ctx());
    await subscribe(db, input({ email: "c@x.fr", game: "projet-5" }), ctx());
    await confirmSubscription(db, tokenFrom(sent[0]!, "confirmer"), NOW);
    const counts = await subscriptionCounts(db);
    expect(counts.find((c) => c.gameId === null)).toMatchObject({ confirmed: 1, pending: 1 });
    expect(counts.find((c) => c.gameId === "g5")).toMatchObject({ confirmed: 0, pending: 1 });
    expect(await subscriptionCounts(db, "g5")).toHaveLength(1);
    expect((await listSubscriptions(db, { page: 1 })).total).toBe(3);
    expect((await listSubscriptions(db, { page: 1, gameId: "newsletter" })).total).toBe(2);
    const row = (await db.select().from(subscriptions))[0]!;
    expect(await deleteSubscription(db, row.id)).toBe(true);
    expect(await db.select().from(subscriptions)).toHaveLength(2);
  });
});

describe("seed /confidentialite", () => {
  const conf = SEED_PAGES.find((p) => p.slug === "confidentialite")!;
  it("texte complet : données, finalité, base légale, durée, droits, contact", () => {
    for (const mot of ["Données collectées", "Finalité", "Base légale", "Durée de conservation", "droits", "contact"]) {
      expect(conf.body.toLowerCase()).toContain(mot.toLowerCase());
    }
  });
  it("met à jour l'ancien texte du seed mais n'écrase jamais une page éditée", async () => {
    const old = conf.previousBodies![0]!;
    await db.insert(pages).values({ id: "p1", slug: "confidentialite", title: "Politique de confidentialité", body: old, published: true, updatedAt: NOW });
    await seedContent(db, NOW);
    expect((await db.select().from(pages).where(eq(pages.slug, "confidentialite")))[0]?.body).toBe(conf.body);
    await db.update(pages).set({ body: "Texte rédigé par l'équipe" }).where(eq(pages.slug, "confidentialite"));
    await seedContent(db, NOW);
    expect((await db.select().from(pages).where(eq(pages.slug, "confidentialite")))[0]?.body).toBe("Texte rédigé par l'équipe");
  });
});
