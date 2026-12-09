import { describe, expect, it } from "vitest";
import { EmailTakenError } from "@/lib/auth/users";
import { createUserSchema } from "@/lib/auth/validation";
import { NotFoundError, SlugTakenError } from "@/lib/content/errors";
import { gameSchema, pageSchema } from "@/lib/content/validation";
import { KeyTakenError } from "@/lib/platform/admin";
import { adminT, localizeAdminMessage } from "./admin";
import { adminEn } from "./admin-en";
import { adminFr } from "./admin-fr";
import { getDictionary } from "./index";

/** Chemins et types de feuille d'un dictionnaire d'admin. */
function leaves(obj: unknown, prefix = ""): string[] {
  if (typeof obj === "string") return [`${prefix}:string`];
  if (typeof obj === "function") return [`${prefix}:function`];
  return Object.entries(obj as Record<string, unknown>).flatMap(([k, v]) => leaves(v, prefix ? `${prefix}.${k}` : k));
}

describe("dictionnaires admin.*", () => {
  it("parité : l'anglais a exactement les clés du français (types de feuille compris)", () => {
    expect(leaves(adminEn).sort()).toEqual(leaves(adminFr).sort());
  });

  it("les dictionnaires publics exposent l'admin et les e-mails", () => {
    expect(getDictionary("fr").admin).toBe(adminFr);
    expect(getDictionary("en").admin).toBe(adminEn);
    expect(adminT("en").dashboard.hello("Ana")).toBe("Hello Ana");
    expect(adminT("fr").dashboard.hello("Ana")).toBe("Bonjour Ana");
  });

  it("les journaux d'audit : chaque action et chaque cible connue a un libellé dans les deux langues", async () => {
    const { AUDIT_ACTIONS } = await import("@/db/schema");
    for (const lang of ["fr", "en"] as const) {
      const j = adminT(lang).journal;
      for (const a of AUDIT_ACTIONS) expect(j.actions[a], `${lang} ${a}`).toBeTruthy();
      for (const target of ["ascendrya_preregistrations", "subscriptions_csv", "subscriptions_list"]) {
        expect((j.targets as Record<string, string>)[target], `${lang} ${target}`).toBeTruthy();
      }
    }
    expect(adminT("en").journal.actions.view_clear).toBe("Clear-text display");
    expect(adminT("fr").journal.actions.view_clear).toBe("Affichage en clair");
  });

  it("les statuts de crash et d'état Localize sont tous traduits", async () => {
    const { CRASH_STATUSES, LOC_STATES } = await import("@/db/schema");
    for (const lang of ["fr", "en"] as const) {
      const t = adminT(lang);
      for (const s of CRASH_STATUSES) expect(t.crashes.statuses[s], `${lang} ${s}`).toBeTruthy();
      for (const s of LOC_STATES) expect(t.localize.states[s], `${lang} ${s}`).toBeTruthy();
    }
  });
});

describe("localizeAdminMessage", () => {
  const first = (r: { success: false; error: { issues: { message: string }[] } } | { success: true }) => (r.success ? "" : r.error.issues[0]!.message);

  it("les clés connues sont exactement les messages de la couche métier (sinon la traduction ne les reconnaît plus)", () => {
    const msgs = [
      new SlugTakenError().message,
      new EmailTakenError().message,
      new KeyTakenError().message,
      first(createUserSchema.safeParse({ email: "x", name: "N", role: "owner", password: "x".repeat(20) })),
      first(createUserSchema.safeParse({ email: "a@b.fr", name: "", role: "owner", password: "x".repeat(20) })),
      first(createUserSchema.safeParse({ email: "a@b.fr", name: "N", role: "autre", password: "x".repeat(20) })),
      first(createUserSchema.safeParse({ email: "a@b.fr", name: "N", role: "owner", password: "court" })),
      first(pageSchema.safeParse({ slug: "", title: "T" })),
      first(pageSchema.safeParse({ slug: "ok", title: "" })),
      first(gameSchema.safeParse({ slug: "Mauvais Slug", name: "N", pitch: "p", status: "en-cours", genre: "g", accentColor: "#112233" })),
    ];
    for (const m of msgs) expect(Object.keys(adminFr.errors.known), m).toContain(m);
  });

  it("en français, le message est gardé ; un message vide devient un message générique", () => {
    expect(localizeAdminMessage("fr", "Ce slug est déjà utilisé.")).toBe("Ce slug est déjà utilisé.");
    expect(localizeAdminMessage("fr", "")).toBe("Données invalides.");
  });

  it("en anglais, un message connu est traduit", () => {
    expect(localizeAdminMessage("en", new SlugTakenError().message)).toBe("This slug is already in use.");
    expect(localizeAdminMessage("en", new KeyTakenError().message)).toBe("This key is already used for this game.");
  });

  it("« X introuvable. » est traduit, et un objet inconnu devient « Item »", () => {
    expect(localizeAdminMessage("en", new NotFoundError("Jeu").message)).toBe("Game not found.");
    expect(localizeAdminMessage("en", new NotFoundError("Média").message)).toBe("Media not found.");
    expect(localizeAdminMessage("en", new NotFoundError("Truc").message)).toBe("Item not found.");
  });

  it("le quota d'IA garde ses chiffres", () => {
    const fr = "Quota journalier d'IA dépassé : 10 tokens déjà consommés aujourd'hui, 20 estimés pour cette traduction, limite 25. Réessayez demain (UTC) ou réduisez la sélection.";
    expect(localizeAdminMessage("en", fr)).toContain("10 tokens already used today, 20 estimated");
    expect(localizeAdminMessage("en", fr)).toContain("limit 25");
  });

  it("un message inconnu ne laisse jamais de français en anglais", () => {
    const out = localizeAdminMessage("en", "Quelque chose d'inattendu s'est produit.");
    expect(out).toBe("Invalid data.");
  });
});
