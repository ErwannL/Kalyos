import { describe, expect, it } from "vitest";
import { maskEmail } from "./mask";

describe("maskEmail", () => {
  it("garde la première lettre et le domaine", () => {
    expect(maskEmail("jean@exemple.fr")).toBe("j***@exemple.fr");
    expect(maskEmail("a@b.co")).toBe("a***@b.co");
  });
  it("ne révèle rien d'une valeur sans partie locale", () => {
    expect(maskEmail("@exemple.fr")).toBe("***");
    expect(maskEmail("pasunemail")).toBe("***");
    expect(maskEmail("")).toBe("***");
  });
});
