import type { KeyboardEvent } from "react";
import { describe, expect, it } from "vitest";
import { scrollLogOnKey } from "./log-keys";

function setup(key: string, target: "button" | "textarea" | "log", mods: Partial<KeyboardEvent> = {}) {
  const log = document.createElement("div");
  Object.defineProperty(log, "clientHeight", { value: 200, configurable: true });
  Object.defineProperty(log, "scrollHeight", { value: 1000, configurable: true });
  const button = document.createElement("button");
  const area = document.createElement("textarea");
  document.body.append(log, button, area);
  const el = target === "button" ? button : target === "textarea" ? area : log;
  let prevented = false;
  const e = { key, target: el, defaultPrevented: false, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, preventDefault: () => (prevented = true), ...mods } as unknown as KeyboardEvent<HTMLElement>;
  return { log, e, prevented: () => prevented };
}

describe("scrollLogOnKey", () => {
  it("PageDown, PageUp, Fin, Début depuis un bouton : la zone défile, la page non (preventDefault)", () => {
    const s = setup("PageDown", "button");
    expect(scrollLogOnKey(s.e, s.log)).toBe(true);
    expect(s.log.scrollTop).toBe(180);
    expect(s.prevented()).toBe(true);
    const up = setup("PageUp", "button");
    up.log.scrollTop = 500;
    scrollLogOnKey(up.e, up.log);
    expect(up.log.scrollTop).toBe(320);
    const end = setup("End", "button");
    scrollLogOnKey(end.e, end.log);
    expect(end.log.scrollTop).toBe(1000);
    const home = setup("Home", "button");
    home.log.scrollTop = 400;
    scrollLogOnKey(home.e, home.log);
    expect(home.log.scrollTop).toBe(0);
  });

  it("ne touche ni au champ de saisie, ni à la zone elle-même, ni aux autres touches ou combinaisons", () => {
    for (const s of [setup("PageDown", "textarea"), setup("PageDown", "log"), setup("ArrowDown", "button"), setup("End", "button", { ctrlKey: true }), setup("End", "button", { shiftKey: true })]) {
      expect(scrollLogOnKey(s.e, s.log)).toBe(false);
      expect(s.prevented()).toBe(false);
      expect(s.log.scrollTop).toBe(0);
    }
  });
});
