import { describe, expect, it } from "vitest";
import { MIN_PASSWORD_LENGTH } from "@/lib/auth/validation";
import { registerSchema } from "@/lib/players/validation";
import { subscribeSchema } from "@/lib/subscriptions/validation";
import { consentText, consentVersion, CONSENT_TEXT_VERSION } from "@/lib/subscriptions/consent";
import { DEFAULT_LANG, isFrOnlyPath, isLegalPath, localizePath, splitLang } from "./config";
import { serializeLangCookie } from "./cookie";
import { en } from "./en";
import { fr } from "./fr";
import { dictionaries, localizeMessage } from "./index";
import { parseAcceptLanguage, preferredLang, suggestLanguage } from "./negotiate";

/** Chemins de toutes les feuilles d'un dictionnaire, avec le type de la feuille (chaîne ou fonction). */
function leaves(obj: unknown, prefix = ""): string[] {
  if (typeof obj === "string") return [`${prefix}:string`];
  if (typeof obj === "function") return [`${prefix}:function`];
  return Object.entries(obj as Record<string, unknown>).flatMap(([k, v]) => leaves(v, prefix ? `${prefix}.${k}` : k));
}

/** Clés légitimement identiques en français et en anglais (noms de langues, mots identiques dans les deux). */
const SAME_IN_BOTH = new Set([
  "common.studio",
  "home.cube.faces.logo",
  "home.cube.faces.studio",
  "home.cube.faces.newsletter",
  "games.version",
  "games.score",
  "admin.githubMembers.column",
  // Admin : mots identiques en français et en anglais (cognats, noms de produit, noms d'objets).
  "admin.common.actions",
  "admin.common.action",
  "admin.common.pagination",
  "admin.common.version",
  "admin.common.notes",
  "admin.common.nav",
  "admin.meta.dashboard",
  "admin.meta.bugs",
  "admin.meta.pages",
  "admin.meta.crash",
  "admin.meta.ascendrya",
  "admin.meta.localize",
  "admin.locale.names.fr",
  "admin.locale.names.en",
  "admin.dashboard.sections.pages",
  "admin.dashboard.sections.bugs",
  "admin.dashboard.sections.ascendrya",
  "admin.dashboard.sections.localize",
  "admin.dashboard.crashes.occurrences",
  "admin.dashboard.releases.title",
  "admin.dashboard.releases.date",
  "admin.dashboard.releases.type",
  "admin.dashboard.releases.stable",
  "admin.dashboard.prereg.total",
  "admin.charts.version",
  "admin.journal.action",
  "admin.journal.filterKeys.page",
  "admin.games.publication",
  "admin.games.form.genre",
  "admin.games.crashKey.section",
  "admin.achievements.description",
  "admin.pages.title",
  "admin.crashes.crash",
  "admin.crashes.occurrences",
  "admin.crashes.message",
  "admin.crashes.archive",
  "admin.ascendrya.title",
  "admin.localize.title",
  "admin.localize.format",
  "admin.localize.memory.expression",
  "admin.errors.things.Page",
  // Agents IA : mots identiques en français et en anglais.
  "agent.launcher.label",
  "agent.sources.title",
  "agent.messages.assistant",
]);

describe("dictionnaires", () => {
  it("en a exactement les mêmes clés que fr (et les mêmes types de feuille)", () => {
    expect(leaves(en).sort()).toEqual(leaves(fr).sort());
  });

  it("aucune valeur vide, et l'anglais diffère du français sauf noms propres", () => {
    const flat = (o: unknown, p = ""): [string, string][] =>
      typeof o === "string"
        ? [[p, o]]
        : typeof o === "function"
          ? []
          : Object.entries(o as Record<string, unknown>).flatMap(([k, v]) => flat(v, p ? `${p}.${k}` : k));
    const frFlat = new Map(flat(fr));
    for (const [key, value] of flat(en)) {
      expect(value.trim(), key).not.toBe("");
      if (key.startsWith("language.names.") || SAME_IN_BOTH.has(key)) continue;
      expect(value, `${key} est resté en français`).not.toBe(frFlat.get(key));
    }
  });

  it("les messages paramétrés fonctionnent dans les deux langues", () => {
    for (const d of Object.values(dictionaries)) {
      expect(d.newsletter.consent()).toBeTruthy();
      expect(d.newsletter.consent("Projet 5")).toContain("Projet 5");
      expect(d.games.visitSite("ascendrya.com")).toContain("ascendrya.com");
      expect(d.account.linkedOn("Ascendrya", "9 décembre")).toContain("Ascendrya");
    }
  });
});

describe("messages de validation", () => {
  const msg = (r: { success: false; error: { issues: { message: string }[] } } | { success: true }) =>
    r.success ? "" : r.error.issues[0]!.message;

  it("les textes français du dictionnaire sont ceux de la couche métier (sinon la traduction ne les reconnaît plus)", () => {
    const base = { email: "a@b.fr", username: "Bob", password: "x".repeat(MIN_PASSWORD_LENGTH), consent: "on" };
    expect(msg(registerSchema.safeParse({ ...base, email: "nope" }))).toBe(fr.errors.invalidEmail);
    expect(msg(registerSchema.safeParse({ ...base, username: "Bo" }))).toBe(fr.errors.usernameInvalid);
    expect(msg(registerSchema.safeParse({ ...base, username: "B".repeat(21) }))).toBe(fr.errors.usernameInvalid);
    expect(msg(registerSchema.safeParse({ ...base, username: "Bo b" }))).toBe(fr.errors.usernameInvalid);
    expect(msg(registerSchema.safeParse({ ...base, username: "joueur123456" }))).toBe(fr.errors.usernameReserved);
    expect(msg(registerSchema.safeParse({ ...base, password: "court" }))).toBe(fr.errors.passwordShort(MIN_PASSWORD_LENGTH));
    expect(msg(registerSchema.safeParse({ ...base, password: "x".repeat(257) }))).toBe(fr.errors.passwordLong);
    expect(msg(registerSchema.safeParse({ ...base, consent: undefined }))).toBe(fr.errors.registerConsent);
    expect(msg(subscribeSchema.safeParse({ email: "nope", consent: "on" }))).toBe(fr.errors.invalidEmail);
    expect(msg(subscribeSchema.safeParse({ email: "a@b.fr" }))).toBe(fr.errors.subscribeConsent);
  });

  it("traduit en anglais, repli générique pour un message inconnu, inchangé en français", () => {
    expect(localizeMessage("en", fr.errors.subscribeConsent, 12)).toBe(en.errors.subscribeConsent);
    expect(localizeMessage("en", fr.errors.passwordShort(12), 12)).toBe(en.errors.passwordShort(12));
    expect(localizeMessage("en", "Un message inattendu.", 12)).toBe(en.errors.invalidData);
    expect(localizeMessage("fr", "Un message inattendu.", 12)).toBe("Un message inattendu.");
  });
});

describe("consentement", () => {
  it("le texte français de référence est inchangé et la version anglaise est tracée à part", () => {
    expect(consentText()).toBe(fr.newsletter.consent());
    expect(consentVersion("fr")).toBe(CONSENT_TEXT_VERSION);
    expect(consentVersion("en")).toBe(`${CONSENT_TEXT_VERSION}-en`);
  });
});

describe("routage de langue", () => {
  it("splitLang : le français reste à la racine, l'anglais sous /en", () => {
    expect(splitLang("/")).toEqual({ lang: "fr", path: "/" });
    expect(splitLang("/jeux/ascendrya")).toEqual({ lang: "fr", path: "/jeux/ascendrya" });
    expect(splitLang("/en")).toEqual({ lang: "en", path: "/" });
    expect(splitLang("/en/jeux/ascendrya")).toEqual({ lang: "en", path: "/jeux/ascendrya" });
    expect(splitLang("/english")).toEqual({ lang: "fr", path: "/english" });
    expect(splitLang("/entree")).toEqual({ lang: "fr", path: "/entree" });
  });

  it("localizePath : inverse de splitLang", () => {
    expect(localizePath("fr", "/jeux")).toBe("/jeux");
    expect(localizePath("en", "/")).toBe("/en");
    expect(localizePath("en", "/jeux")).toBe("/en/jeux");
    expect(localizePath("en", "/compte/connexion?supprime=1")).toBe("/en/compte/connexion?supprime=1");
    for (const p of ["/", "/studio", "/jeux/x"]) expect(splitLang(localizePath("en", p))).toEqual({ lang: "en", path: p });
    expect(DEFAULT_LANG).toBe("fr");
  });

  it("chemins réservés au français et pages légales", () => {
    expect(isFrOnlyPath("/admin")).toBe(true);
    expect(isFrOnlyPath("/admin/jeux")).toBe(true);
    expect(isFrOnlyPath("/api/v1/me")).toBe(true);
    expect(isFrOnlyPath("/administration")).toBe(false);
    expect(isFrOnlyPath("/jeux")).toBe(false);
    expect(isLegalPath("/mentions-legales")).toBe(true);
    expect(isLegalPath("/confidentialite")).toBe(true);
    expect(isLegalPath("/studio")).toBe(false);
  });
});

describe("choix de la langue", () => {
  it("parseAcceptLanguage : ordre par q, q=0 et * ignorés", () => {
    expect(parseAcceptLanguage("fr-FR,fr;q=0.9,en;q=0.8")).toEqual(["fr-fr", "fr", "en"]);
    expect(parseAcceptLanguage("en;q=0.5, de;q=0.9, *;q=0.1, fr;q=0")).toEqual(["de", "en"]);
    expect(parseAcceptLanguage(null)).toEqual([]);
    expect(parseAcceptLanguage("")).toEqual([]);
  });

  it("preferredLang : première langue prise en charge", () => {
    expect(preferredLang("en-GB,en;q=0.9")).toBe("en");
    expect(preferredLang("de-DE,de;q=0.9,en;q=0.5")).toBe("en");
    expect(preferredLang("de-DE,es;q=0.8")).toBeNull();
    expect(preferredLang(undefined)).toBeNull();
  });

  it("suggestLanguage : suggère sans jamais imposer", () => {
    // Première visite : Accept-Language seulement.
    expect(suggestLanguage({ current: "fr", acceptLanguage: "en-US,en;q=0.9" })).toBe("en");
    expect(suggestLanguage({ current: "fr", acceptLanguage: "fr-FR,fr;q=0.9,en;q=0.5" })).toBeNull();
    expect(suggestLanguage({ current: "en", acceptLanguage: "fr-FR" })).toBe("fr");
    expect(suggestLanguage({ current: "fr", acceptLanguage: "de" })).toBeNull();
    expect(suggestLanguage({ current: "fr" })).toBeNull();
    // Choix mémorisé : il prime sur Accept-Language, et il n'y a plus de suggestion s'il correspond à la page.
    expect(suggestLanguage({ current: "fr", cookie: "fr", acceptLanguage: "en" })).toBeNull();
    expect(suggestLanguage({ current: "en", cookie: "en", acceptLanguage: "fr" })).toBeNull();
    expect(suggestLanguage({ current: "fr", cookie: "en", acceptLanguage: "fr" })).toBe("en");
    // Cookie invalide : ignoré, retour à Accept-Language.
    expect(suggestLanguage({ current: "fr", cookie: "klingon", acceptLanguage: "en" })).toBe("en");
  });

  it("cookie de langue : fonctionnel, un an, Secure seulement en https", () => {
    expect(serializeLangCookie("en", false)).toBe("kalyos_lang=en; Path=/; Max-Age=31536000; SameSite=Lax");
    expect(serializeLangCookie("fr", true)).toContain("; Secure");
  });
});
