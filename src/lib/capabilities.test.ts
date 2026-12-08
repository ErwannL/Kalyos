import { describe, expect, it, vi } from "vitest";
import {
  chooseRenderMode,
  detectWebGL,
  measureFps,
  prefersReducedMotion,
} from "./capabilities";

describe("detectWebGL", () => {
  it("renvoie true si webgl2 est disponible", () => {
    expect(detectWebGL(() => ({ getContext: (id) => (id === "webgl2" ? {} : null) }))).toBe(true);
  });
  it("renvoie true si seul webgl est disponible", () => {
    expect(detectWebGL(() => ({ getContext: (id) => (id === "webgl" ? {} : null) }))).toBe(true);
  });
  it("renvoie false si aucun contexte", () => {
    expect(detectWebGL(() => ({ getContext: () => null }))).toBe(false);
  });
  it("renvoie false si la création lève une exception", () => {
    expect(
      detectWebGL(() => {
        throw new Error("boom");
      }),
    ).toBe(false);
  });
  it("renvoie false si getContext lève une exception", () => {
    expect(
      detectWebGL(() => ({
        getContext: () => {
          throw new Error("boom");
        },
      })),
    ).toBe(false);
  });
});

describe("prefersReducedMotion", () => {
  it("renvoie true si la requête correspond", () => {
    const mm = vi.fn(() => ({ matches: true }));
    expect(prefersReducedMotion(mm)).toBe(true);
    expect(mm).toHaveBeenCalledWith("(prefers-reduced-motion: reduce)");
  });
  it("renvoie false sinon", () => {
    expect(prefersReducedMotion(() => ({ matches: false }))).toBe(false);
  });
  it("renvoie false si matchMedia lève une exception", () => {
    expect(
      prefersReducedMotion(() => {
        throw new Error("boom");
      }),
    ).toBe(false);
  });
  it("utilise window.matchMedia par défaut (jsdom : absent -> false)", () => {
    expect(prefersReducedMotion()).toBe(false);
  });
});

describe("measureFps", () => {
  function fake(stepMs: number) {
    let t = 0;
    const now = () => t;
    const raf = (cb: () => void) => {
      t += stepMs;
      cb();
    };
    return { now, raf };
  }
  it("calcule 60 fps pour des frames de ~16.67 ms", async () => {
    const { now, raf } = fake(1000 / 60);
    expect(await measureFps(30, now, raf)).toBeCloseTo(60, 5);
  });
  it("calcule 10 fps pour des frames de 100 ms", async () => {
    const { now, raf } = fake(100);
    expect(await measureFps(10, now, raf)).toBeCloseTo(10, 5);
  });
  it("gère frames invalide (min 1)", async () => {
    const { now, raf } = fake(50);
    expect(await measureFps(0, now, raf)).toBeCloseTo(20, 5);
  });
  it("renvoie Infinity si le temps ne progresse pas", async () => {
    expect(await measureFps(5, () => 0, (cb) => cb())).toBe(Number.POSITIVE_INFINITY);
  });
});

describe("chooseRenderMode", () => {
  it("3d si tout est bon", () => {
    expect(chooseRenderMode({ webgl: true, reducedMotion: false, fps: 60 })).toBe("3d");
  });
  it("3d à exactement 30 fps", () => {
    expect(chooseRenderMode({ webgl: true, reducedMotion: false, fps: 30 })).toBe("3d");
  });
  it("lite sans WebGL", () => {
    expect(chooseRenderMode({ webgl: false, reducedMotion: false, fps: 60 })).toBe("lite");
  });
  it("lite avec reduced motion", () => {
    expect(chooseRenderMode({ webgl: true, reducedMotion: true, fps: 60 })).toBe("lite");
  });
  it("lite si fps < 30", () => {
    expect(chooseRenderMode({ webgl: true, reducedMotion: false, fps: 29.9 })).toBe("lite");
  });
  it("lite si fps est NaN", () => {
    expect(chooseRenderMode({ webgl: true, reducedMotion: false, fps: Number.NaN })).toBe("lite");
  });
});
