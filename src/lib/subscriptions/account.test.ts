// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { games, subscriptions } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import { deletePlayerAccount, exportPlayerData, registerPlayer } from "@/lib/players/accounts";
import { listAvailableLists, listPlayerSubscriptions, subscribeFromAccount, unsubscribeFromAccount } from "./account";
import { confirmSubscription, subscribe } from "./service";
import { hashToken } from "./tokens";
import type { MailMessage } from "./mailer";

type TestDb = Awaited<ReturnType<typeof createTestDb>>;
let db: TestDb;
let sent: MailMessage[];
const PW = "un-mot-de-passe-solide";
const mk = (email: string) => ({ email, username: email.split("@")[0], password: PW, consent: "on" });
const ctx = () => ({ ip: null, mailer: { send: async (m: MailMessage) => void sent.push(m) }, baseUrl: "https://k.test" });

async function player(email: string) {
  const r = await registerPlayer(db, mk(email), null);
  if (r.status !== 201) throw new Error(`inscription ${JSON.stringify(r)}`);
  return r.player;
}
async function confirmFromMail() {
  const link = sent.at(-1)!.text.split("\n").find((l) => l.includes("/abonnement/confirmer"))!;
  return confirmSubscription(db, decodeURIComponent(link.split("token=")[1]!));
}

beforeEach(async () => {
  db = await createTestDb();
  sent = [];
  await db.insert(games).values({ id: "g1", slug: "jeu5", name: "Jeu 5", pitch: "p", status: "en-projet", genre: "g", accentColor: "#000000", published: true, updatedAt: new Date() });
});

describe("newsletter dans le compte joueur", () => {
  it("abonnement depuis le compte : consentement requis, e-mail du compte, double opt-in conservé", async () => {
    const p = await player("alice@exemple.fr");
    expect((await subscribeFromAccount(db, p, {}, ctx())).status).toBe("invalid");
    expect(await db.select().from(subscriptions)).toHaveLength(0);

    expect((await subscribeFromAccount(db, p, { consent: "on" }, ctx())).status).toBe("ok");
    const [row] = await db.select().from(subscriptions);
    expect(row).toMatchObject({ email: "alice@exemple.fr", playerId: p.id, gameId: null, confirmedAt: null });
    expect(row?.consentAt).toBeInstanceOf(Date);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.to).toBe("alice@exemple.fr");

    expect((await listPlayerSubscriptions(db, p.id))[0]).toMatchObject({ label: "Newsletter du studio", confirmedAt: null });
    expect(await confirmFromMail()).toBe("confirmed");
    expect((await listPlayerSubscriptions(db, p.id))[0]?.confirmedAt).toBeInstanceOf(Date);
  });

  it("listes disponibles : newsletter et jeux en-projet non encore abonnés", async () => {
    const p = await player("alice@exemple.fr");
    expect((await listAvailableLists(db, p.id)).map((l) => l.label)).toEqual(["Newsletter du studio", "Jeu 5"]);
    await subscribeFromAccount(db, p, { consent: "on", game: "jeu5" }, ctx());
    expect((await listAvailableLists(db, p.id)).map((l) => l.label)).toEqual(["Newsletter du studio"]);
  });

  it("contrôle d'accès : un joueur ne voit ni ne supprime les abonnements d'un autre", async () => {
    const a = await player("alice@exemple.fr");
    const b = await player("bob@exemple.fr");
    await subscribeFromAccount(db, a, { consent: "on" }, ctx());
    const [mineA] = await listPlayerSubscriptions(db, a.id);
    expect(await listPlayerSubscriptions(db, b.id)).toHaveLength(0);

    expect(await unsubscribeFromAccount(db, b, mineA!.id)).toBe(false);
    expect(await db.select().from(subscriptions)).toHaveLength(1);
    expect(await unsubscribeFromAccount(db, a, mineA!.id)).toBe(true);
    expect(await db.select().from(subscriptions)).toHaveLength(0);
  });

  it("export RGPD : inclut les abonnements du joueur, sans jeton ni e-mail d'un autre", async () => {
    const a = await player("alice@exemple.fr");
    const b = await player("bob@exemple.fr");
    await subscribeFromAccount(db, a, { consent: "on" }, ctx());
    await subscribeFromAccount(db, a, { consent: "on", game: "jeu5" }, ctx());
    await subscribeFromAccount(db, b, { consent: "on" }, ctx());
    const data = await exportPlayerData(db, a.id);
    expect(data?.newsletter_subscriptions.map((s) => s.list).sort()).toEqual(["jeu5", "newsletter"]);
    expect(data?.newsletter_subscriptions[0]).toHaveProperty("consent_text_version");
    const text = JSON.stringify(data);
    expect(text).not.toContain("bob@exemple.fr");
    expect(data?.newsletter_subscriptions).toHaveLength(2);
    for (const [, tok] of sent.map((m) => m.text.match(/token=([^\s&]+)/)!)) expect(text).not.toContain(tok!);
    expect(text).not.toContain(hashToken("x"));
  });

  it("compte unique : l'inscription rattache les abonnements anonymes de la même adresse (contrat du 11 décembre 2026)", async () => {
    // Choix du contrat : l'adresse du compte n'est pas vérifiée, le rattachement se fait quand même (risque documenté).
    await subscribe(db, { email: "tiers@exemple.fr", consent: "on" }, ctx());
    expect(await confirmFromMail()).toBe("confirmed");
    const [anon] = await db.select().from(subscriptions);
    expect(anon?.playerId).toBeNull();
    const p = await player("tiers@exemple.fr");

    expect((await listPlayerSubscriptions(db, p.id)).map((s) => s.id)).toEqual([anon!.id]);
    // S'abonner de nouveau à la même liste : déjà confirmée, rien n'est envoyé.
    const before = sent.length;
    expect((await subscribeFromAccount(db, p, { consent: "on" }, ctx())).status).toBe("ok");
    expect(sent).toHaveLength(before);
    expect(await db.select().from(subscriptions)).toHaveLength(1);
    // Un compte créé ensuite avec une autre adresse ne voit rien.
    const other = await player("autre@exemple.fr");
    expect(await listPlayerSubscriptions(db, other.id)).toHaveLength(0);
    expect(await unsubscribeFromAccount(db, other, anon!.id)).toBe(false);
    // La suppression du compte supprime l'abonnement rattaché.
    expect((await deletePlayerAccount(db, p.id, PW)).status).toBe(204);
    expect(await db.select().from(subscriptions)).toHaveLength(0);
  });

  it("suppression du compte : supprime ses abonnements (et eux seuls)", async () => {
    const a = await player("alice@exemple.fr");
    const b = await player("bob@exemple.fr");
    await subscribeFromAccount(db, a, { consent: "on" }, ctx());
    await subscribeFromAccount(db, b, { consent: "on" }, ctx());
    expect((await deletePlayerAccount(db, a.id, PW)).status).toBe(204);
    const left = await db.select().from(subscriptions);
    expect(left.map((s) => s.email)).toEqual(["bob@exemple.fr"]);
    expect(await db.select().from(subscriptions).where(eq(subscriptions.email, "alice@exemple.fr"))).toHaveLength(0);
  });
});
