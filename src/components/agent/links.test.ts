import { describe, expect, it } from "vitest";
import { isAllowedLink, localizeInternalHref } from "./links";

const sources = [{ url: "https://ascendrya.com/patch-1" }, { url: null }, { url: "/jeux/ascendrya" }];

describe("isAllowedLink", () => {
  it("accepte un chemin interne", () => {
    expect(isAllowedLink("/page", [])).toBe(true);
    expect(isAllowedLink("/", [])).toBe(true);
    expect(isAllowedLink("/jeux/ascendrya?x=1#a", [])).toBe(true);
  });

  it("refuse les chemins qui sortent du site", () => {
    expect(isAllowedLink("//evil.example", sources)).toBe(false);
    expect(isAllowedLink("/\\evil.example", sources)).toBe(false);
    expect(isAllowedLink("/a\\b", sources)).toBe(false);
    expect(isAllowedLink("/\t/evil.example", sources)).toBe(false);
    expect(isAllowedLink("/ //evil.example", sources)).toBe(false);
  });

  it("refuse les autres schémas et les URL hors sources", () => {
    expect(isAllowedLink("javascript:alert(1)", sources)).toBe(false);
    expect(isAllowedLink("data:text/html,x", sources)).toBe(false);
    expect(isAllowedLink("http://ascendrya.com/patch-1", sources)).toBe(false);
    expect(isAllowedLink("https://evil.example", sources)).toBe(false);
    expect(isAllowedLink("https://ascendrya.com/patch-1/", sources)).toBe(false);
    expect(isAllowedLink("mailto:a@b.fr", sources)).toBe(false);
    expect(isAllowedLink("page", sources)).toBe(false);
  });

  it("refuse un lien vide ou absent", () => {
    expect(isAllowedLink("", sources)).toBe(false);
    expect(isAllowedLink(undefined, sources)).toBe(false);
    expect(isAllowedLink(null, sources)).toBe(false);
  });

  it("accepte une URL https strictement égale à l'url d'une source", () => {
    expect(isAllowedLink("https://ascendrya.com/patch-1", sources)).toBe(true);
  });
});

describe("localizeInternalHref", () => {
  it("en français, le chemin reste tel quel et un préfixe /en est retiré", () => {
    expect(localizeInternalHref("fr", "/compte")).toBe("/compte");
    expect(localizeInternalHref("fr", "/en/compte")).toBe("/compte");
  });

  it("en anglais, le préfixe est ajouté une seule fois", () => {
    expect(localizeInternalHref("en", "/compte")).toBe("/en/compte");
    expect(localizeInternalHref("en", "/en/compte")).toBe("/en/compte");
    expect(localizeInternalHref("en", "/")).toBe("/en");
    expect(localizeInternalHref("en", "/en")).toBe("/en");
    expect(localizeInternalHref("en", "/presse#contact")).toBe("/en/presse#contact");
  });

  it("les chemins sans traduction ne sont pas préfixés", () => {
    expect(localizeInternalHref("en", "/media/abc.png")).toBe("/media/abc.png");
    expect(localizeInternalHref("en", "/api/v1")).toBe("/api/v1");
  });
});
