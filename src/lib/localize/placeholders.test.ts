import { describe, expect, it } from "vitest";
import { checkPlaceholders, extractPlaceholders } from "./placeholders";

describe("placeholders Unreal", () => {
  it("extrait {0}, {Name}, balises RichText et </>", () => {
    expect(extractPlaceholders('Hello {0}, <Bold>{PlayerName}</> <img id="x"/> a < b')).toEqual(["{0}", "<Bold>", "{PlayerName}", "</>", '<img id="x"/>']);
  });
  it("accepte un réordonnancement, refuse un manque, un ajout ou un doublon perdu", () => {
    expect(checkPlaceholders("{0} gave {1}", "{1} donné par {0}").ok).toBe(true);
    expect(checkPlaceholders("{0} gave {1}", "{0} donné")).toMatchObject({ ok: false, missing: ["{1}"] });
    expect(checkPlaceholders("<b>x</>", "<b>x")).toMatchObject({ ok: false, missing: ["</>"] });
    expect(checkPlaceholders("{0}", "{0} {1}")).toMatchObject({ ok: false, extra: ["{1}"] });
    expect(checkPlaceholders("{0} {0}", "{0}")).toMatchObject({ ok: false, missing: ["{0}"] });
    expect(checkPlaceholders("{Name}", "{Nom}")).toMatchObject({ ok: false });
  });
});
