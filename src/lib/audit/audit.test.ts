// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { auditLog, pages, subscriptions, users } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import { seedContent } from "@/db/seed";
import { SEED_PAGES } from "@/content/seed-pages";
import { confirmedSubscriptionsExport } from "@/lib/subscriptions/queries";
import { purgeExpiredSubscriptions } from "@/lib/subscriptions/service";
import { AUDIT_RETENTION_MS, listAudit, purgeOldAudit, recordAscendryaView, recordAudit, recordSubscriptionsView, sanitizeFilters } from "./index";

vi.mock("server-only", () => ({}));

let db: Awaited<ReturnType<typeof createTestDb>>;
const NOW = new Date("2026-12-10T12:00:00.000Z");
const owner = { id: "u-owner", role: "owner" as const };
const editor = { id: "u-editor", role: "editor" as const };

beforeEach(async () => {
  db = await createTestDb();
  await db.insert(users).values([
    { id: "u-owner", email: "owner@x.test", name: "Olivia", passwordHash: "x", role: "owner", createdAt: NOW },
    { id: "u-editor", email: "editor@x.test", name: "Edgar", passwordHash: "x", role: "editor", createdAt: NOW },
  ]);
});

describe("journal des consultations", () => {
  it("écrit une entrée avec auteur, action, cible, nombre de lignes et filtres", async () => {
    await recordAudit(db, { userId: "u-owner", action: "export_csv", target: "subscriptions_csv", rowCount: 7 }, NOW);
    const [row] = await db.select().from(auditLog);
    expect(row).toMatchObject({ userId: "u-owner", action: "export_csv", target: "subscriptions_csv", rowCount: 7, filters: "{}", createdAt: NOW });
    const list = await listAudit(db, 1);
    expect(list.total).toBe(1);
    expect(list.items[0]).toMatchObject({ userName: "Olivia", rowCount: 7 });
  });

  it("n'accepte aucune adresse e-mail dans les filtres (clés inconnues et valeurs avec « @ » écartées)", async () => {
    expect(sanitizeFilters({ page: 2, lang: "fr" })).toBe('{"page":2,"lang":"fr"}');
    const dirty = { page: 1, lang: "jean@exemple.fr", jeu: "a b", email: "jean@exemple.fr" } as never;
    expect(sanitizeFilters(dirty)).toBe('{"page":1}');
    await recordAudit(db, { userId: "u-owner", action: "view_clear", target: "t", rowCount: 1, filters: dirty });
    const [row] = await db.select().from(auditLog);
    expect(JSON.stringify(row)).not.toContain("@");
  });

  it("owner : l'affichage en clair d'Ascendrya est journalisé, sans e-mail", async () => {
    expect(await recordAscendryaView(db, owner, { rowCount: 50, page: 2, lang: "en" })).toBe(true);
    const [row] = await db.select().from(auditLog);
    expect(row).toMatchObject({ action: "view_clear", target: "ascendrya_preregistrations", rowCount: 50, filters: '{"page":2,"lang":"en"}' });
    expect(JSON.stringify(row)).not.toContain("@");
  });

  it("owner : l'affichage en clair de la liste des abonnés est journalisé (audit 258), sans e-mail ; editor : non", async () => {
    expect(await recordSubscriptionsView(db, owner, { rowCount: 20, page: 3, jeu: "projet-2" })).toBe(true);
    expect(await recordSubscriptionsView(db, editor, { rowCount: 20, page: 1 })).toBe(false);
    const rows = await db.select().from(auditLog);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ action: "view_clear", target: "subscriptions_list", rowCount: 20, filters: '{"page":3,"jeu":"projet-2"}' });
    expect(JSON.stringify(rows[0])).not.toContain("@");
  });

  it("editor : la vue masquée n'est pas journalisée", async () => {
    expect(await recordAscendryaView(db, editor, { rowCount: 50, page: 1 })).toBe(false);
    expect(await db.select().from(auditLog)).toHaveLength(0);
  });

  it("export CSV : le nombre de lignes correspond aux abonnés confirmés, et le journal ne contient pas leurs adresses", async () => {
    await db.insert(subscriptions).values(
      ["a@exemple.fr", "b@exemple.fr"].map((email, i) => ({
        id: `s${i}`, email, gameId: null, consentTextVersion: "v1", consentAt: NOW, confirmedAt: NOW,
        confirmTokenHash: `c${i}`, unsubscribeTokenHash: `u${i}`, source: "home", createdAt: NOW,
      })),
    );
    const { rowCount } = await confirmedSubscriptionsExport(db);
    expect(rowCount).toBe(2);
    await recordAudit(db, { userId: "u-owner", action: "export_csv", target: "subscriptions_csv", rowCount });
    expect(JSON.stringify(await db.select().from(auditLog))).not.toContain("exemple.fr");
  });

  it("conserve l'entrée (sans auteur) si le compte staff est supprimé", async () => {
    await recordAudit(db, { userId: "u-editor", action: "export_csv", target: "subscriptions_csv", rowCount: 1 });
    await db.delete(users).where(eq(users.id, "u-editor"));
    expect((await listAudit(db, 1)).items[0]?.userName).toBeNull();
  });

  it("pagine par 50", async () => {
    for (let i = 0; i < 55; i++) await recordAudit(db, { userId: "u-owner", action: "export_csv", target: "subscriptions_csv", rowCount: i }, new Date(NOW.getTime() + i));
    const p1 = await listAudit(db, 1);
    expect([p1.items.length, p1.pages, p1.total]).toEqual([50, 2, 55]);
    expect((await listAudit(db, 2)).items).toHaveLength(5);
  });
});

describe("rétention", () => {
  it("purge les entrées de plus d'un an, via la purge des abonnements", async () => {
    const old = new Date(NOW.getTime() - AUDIT_RETENTION_MS - 1000);
    const recent = new Date(NOW.getTime() - AUDIT_RETENTION_MS + 86_400_000);
    await recordAudit(db, { userId: "u-owner", action: "export_csv", target: "subscriptions_csv", rowCount: 1 }, old);
    await recordAudit(db, { userId: "u-owner", action: "export_csv", target: "subscriptions_csv", rowCount: 2 }, recent);
    expect(await purgeExpiredSubscriptions(db, NOW)).toBe(0);
    expect((await db.select().from(auditLog)).map((r) => r.rowCount)).toEqual([2]);
    expect(await purgeOldAudit(db, NOW)).toBe(0);
  });
});

describe("seed des mentions légales", () => {
  const mentions = SEED_PAGES.find((p) => p.slug === "mentions-legales")!;
  const conf = SEED_PAGES.find((p) => p.slug === "confidentialite")!;

  it("cite l'éditeur, laisse adresse et hébergeur à compléter, et dit qu'il n'y a pas de contact", () => {
    expect(mentions.body).toContain("Éditeur et directeur de la publication** : Erwann Laplante");
    for (const k of ["Adresse", "Hébergeur"]) expect(mentions.body).toMatch(new RegExp(`${k}\\*\\* : À compléter`));
    expect(mentions.body).toContain("Contact** : Pas encore d'adresse de contact.");
  });

  it("la politique de confidentialité cite le même responsable", () => {
    expect(conf.body).toContain("Erwann Laplante");
  });

  it("met à jour l'ancien texte provisoire mais jamais une page éditée", async () => {
    await db.insert(pages).values({ id: "p1", slug: "mentions-legales", title: "Mentions légales", body: mentions.previousBodies![0]!, published: true, updatedAt: NOW });
    await seedContent(db, NOW);
    expect((await db.select().from(pages).where(eq(pages.slug, "mentions-legales")))[0]?.body).toBe(mentions.body);
    await db.update(pages).set({ body: "Texte rédigé par l'équipe" }).where(eq(pages.slug, "mentions-legales"));
    await seedContent(db, NOW);
    expect((await db.select().from(pages).where(eq(pages.slug, "mentions-legales")))[0]?.body).toBe("Texte rédigé par l'équipe");
  });

  it("met à jour la version précédente de la confidentialité", async () => {
    await db.insert(pages).values({ id: "p2", slug: "confidentialite", title: "x", body: conf.previousBodies![1]!, published: true, updatedAt: NOW });
    await seedContent(db, NOW);
    expect((await db.select().from(pages).where(eq(pages.slug, "confidentialite")))[0]?.body).toBe(conf.body);
  });
});
