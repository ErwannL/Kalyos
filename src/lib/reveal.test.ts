import { describe, expect, it, vi } from "vitest";
import { HIDDEN_CLASS, VISIBLE_CLASS, setupReveal } from "./reveal";

function makeEl(top: number) {
  const classes = new Set<string>();
  return {
    classes,
    classList: { add: (c: string) => classes.add(c), remove: (c: string) => classes.delete(c) },
    getBoundingClientRect: () => ({ top }),
  };
}

describe("setupReveal", () => {
  it("ne fait rien en reduced motion (contenu visible)", () => {
    const el = makeEl(2000);
    const createObserver = vi.fn();
    setupReveal(el, { reducedMotion: true, viewportHeight: 800, createObserver });
    expect(el.classes.size).toBe(0);
    expect(createObserver).not.toHaveBeenCalled();
  });

  it("ne masque pas un élément déjà visible", () => {
    const el = makeEl(100);
    setupReveal(el, { reducedMotion: false, viewportHeight: 800, createObserver: vi.fn() });
    expect(el.classes.has(HIDDEN_CLASS)).toBe(false);
    expect(el.classes.has(VISIBLE_CLASS)).toBe(true);
  });

  it("masque puis révèle un élément sous la ligne de flottaison", () => {
    const el = makeEl(2000);
    let cb: Parameters<Parameters<typeof setupReveal>[1]["createObserver"] & object>[0] = () => {};
    const disconnect = vi.fn();
    setupReveal(el, {
      reducedMotion: false,
      viewportHeight: 800,
      createObserver: (c) => {
        cb = c;
        return { observe: vi.fn(), disconnect };
      },
    });
    expect(el.classes.has(HIDDEN_CLASS)).toBe(true);
    cb([{ isIntersecting: true, target: el }]);
    expect(el.classes.has(HIDDEN_CLASS)).toBe(false);
    expect(el.classes.has(VISIBLE_CLASS)).toBe(true);
    expect(disconnect).toHaveBeenCalled();
  });

  it("sans IntersectionObserver, laisse le contenu visible", () => {
    const el = makeEl(2000);
    setupReveal(el, { reducedMotion: false, viewportHeight: 800 });
    expect(el.classes.size).toBe(0);
  });
});
