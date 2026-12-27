import { describe, expect, it } from "vitest";
import { LowFpsMonitor } from "./fps";
import {
  CUBE_FACES,
  faceLabel,
  faceToProgress,
  insideProgress,
  progressToScroll,
  scrollToState,
  snapProgress,
  trackProgress,
} from "./scroll";
import { FALLBACK_PALETTE, readPalette } from "./theme";
import { plainText, wrapLines } from "./text";
import { transitionTarget, type ClickInfo } from "./transition";

describe("scroll -> face", () => {
  it("commence sur la face 0, sans zoom", () => {
    expect(scrollToState(0)).toEqual({ position: 0, face: 0, zoom: 0, inside: false });
  });

  it("chaque face est atteinte exactement à sa progression", () => {
    for (let f = 0; f < CUBE_FACES; f++) {
      const s = scrollToState(faceToProgress(f));
      expect(s.face).toBe(f);
      expect(s.position).toBeCloseTo(f, 9);
      expect(s.zoom).toBe(0);
    }
  });

  it("la face ne recule jamais quand on scrolle vers le bas (monotone)", () => {
    let prev = -1;
    for (let i = 0; i <= 1000; i++) {
      const s = scrollToState(i / 1000);
      expect(s.position).toBeGreaterThanOrEqual(prev);
      prev = s.position;
    }
  });

  it("garde des paliers : le cube reste sur sa face autour de chaque face", () => {
    const p = faceToProgress(2);
    const eps = 0.04 / (CUBE_FACES + 0.6);
    expect(scrollToState(p - eps).face).toBe(2);
    expect(scrollToState(p + eps).face).toBe(2);
    expect(scrollToState(p - eps).position).toBeCloseTo(2, 3);
  });

  it("zoome à partir de la dernière face puis affiche la scène intérieure", () => {
    const last = faceToProgress(CUBE_FACES - 1);
    const mid = (last + insideProgress()) / 2;
    const s = scrollToState(mid);
    expect(s.face).toBe(CUBE_FACES - 1);
    expect(s.zoom).toBeGreaterThan(0);
    expect(s.zoom).toBeLessThan(1);
    expect(s.inside).toBe(false);
    expect(scrollToState(insideProgress()).inside).toBe(true);
    expect(scrollToState(1)).toMatchObject({ face: CUBE_FACES - 1, zoom: 1, inside: true });
  });

  it("borne les entrées invalides", () => {
    expect(scrollToState(-3).face).toBe(0);
    expect(scrollToState(7).inside).toBe(true);
    expect(scrollToState(Number.NaN).face).toBe(0);
  });

  it("snap doux : face la plus proche, ne reste jamais en plein zoom, rien une fois à l'intérieur", () => {
    const p1 = faceToProgress(1);
    expect(snapProgress(p1 + 0.01)).toBeCloseTo(p1, 9);
    const between = (faceToProgress(1) + faceToProgress(2)) / 2;
    expect([faceToProgress(1), faceToProgress(2)]).toContain(snapProgress(between + 0.001));
    const last = faceToProgress(CUBE_FACES - 1);
    const zoom = insideProgress() - last;
    expect(snapProgress(last + zoom * 0.3)).toBeCloseTo(last, 9);
    expect(snapProgress(last + zoom * 0.57)).toBeCloseTo(insideProgress(), 9);
    expect(snapProgress(insideProgress())).toBeNull();
    expect(snapProgress(1)).toBeNull();
  });

  it("convertit scrollY <-> progression de piste", () => {
    // piste de 6 écrans de 800 px à 1000 px du haut : distance utile 4000 px
    expect(trackProgress(1000, 1000, 4800, 800)).toBe(0);
    expect(trackProgress(3000, 1000, 4800, 800)).toBeCloseTo(0.5, 9);
    expect(trackProgress(99999, 1000, 4800, 800)).toBe(1);
    expect(trackProgress(0, 1000, 4800, 800)).toBe(0);
    expect(progressToScroll(0.5, 1000, 4800, 800)).toBe(3000);
    expect(trackProgress(10, 0, 500, 800)).toBe(0);
  });

  it("formate l'étiquette 01 / 05", () => {
    expect(faceLabel(0)).toBe("01 / 05");
    expect(faceLabel(4)).toBe("05 / 05");
    expect(faceLabel(9)).toBe("05 / 05");
  });
});

describe("LowFpsMonitor", () => {
  it("ne déclenche pas à 60 fps", () => {
    const m = new LowFpsMonitor();
    for (let i = 0; i < 400; i++) expect(m.push(16.7)).toBe(false);
  });

  it("déclenche quand le FPS reste sous 30 pendant 2 s", () => {
    const m = new LowFpsMonitor();
    let triggered = false;
    let elapsed = 0;
    for (let i = 0; i < 100 && !triggered; i++) {
      triggered = m.push(50); // 20 fps
      elapsed += 50;
    }
    expect(triggered).toBe(true);
    expect(elapsed).toBeGreaterThanOrEqual(2000);
    expect(elapsed).toBeLessThan(2400);
  });

  it("ignore les premières images après un redémarrage de boucle", () => {
    const m = new LowFpsMonitor(30, 100, 3);
    m.reset();
    expect(m.push(500)).toBe(false);
    expect(m.push(500)).toBe(false);
    expect(m.push(500)).toBe(false);
    expect(m.push(500)).toBe(true);
  });
});

describe("palette", () => {
  it("retombe sur l'identité encre / os / vermillon", () => {
    expect(readPalette(() => "")).toEqual(FALLBACK_PALETTE);
    expect(FALLBACK_PALETTE.accent).toBe("#FF4A1C");
  });

  it("suit les variables --color-* du thème", () => {
    const vars: Record<string, string> = { "--color-bg": " #101010 ", "--color-accent": "rgb(1, 2, 3)", "--color-fg": "pas une couleur" };
    const p = readPalette((n) => vars[n] ?? "");
    expect(p.ink).toBe("#101010");
    expect(p.accent).toBe("rgb(1, 2, 3)");
    expect(p.bone).toBe(FALLBACK_PALETTE.bone);
  });
});

describe("texte des faces", () => {
  it("retire le Markdown", () => {
    expect(plainText("Un **studio** [indépendant](https://x.y) _fait_\nà trois.")).toBe("Un studio indépendant fait à trois.");
  });

  it("coupe en lignes et tronque avec une ellipse", () => {
    const measure = (s: string) => s.length * 10;
    expect(wrapLines(measure, "aaa bbb ccc ddd", 70, 5)).toEqual(["aaa bbb", "ccc ddd"]);
    const cut = wrapLines(measure, "aaa bbb ccc ddd eee fff", 70, 2);
    expect(cut).toHaveLength(2);
    expect(cut[1]?.endsWith("…")).toBe(true);
  });
});

describe("transition de page", () => {
  const base: ClickInfo = {
    href: "/studio",
    target: null,
    download: false,
    button: 0,
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    defaultPrevented: false,
  };
  const o = "http://localhost:3100";

  it("accepte les liens internes publics", () => {
    expect(transitionTarget(base, o, "/")).toBe("/studio");
    expect(transitionTarget({ ...base, href: "/en/jeux/ascendrya" }, o, "/en")).toBe("/en/jeux/ascendrya");
    expect(transitionTarget({ ...base, href: "/presse" }, o, "/jeux/x")).toBe("/presse");
  });

  it("refuse admin, API, liens externes, modificateurs et même page", () => {
    expect(transitionTarget({ ...base, href: "/admin" }, o, "/")).toBeNull();
    expect(transitionTarget({ ...base, href: "/en/admin/jeux" }, o, "/")).toBeNull();
    expect(transitionTarget({ ...base, href: "/api/x" }, o, "/")).toBeNull();
    expect(transitionTarget({ ...base, href: "https://ascendrya.com" }, o, "/")).toBeNull();
    expect(transitionTarget({ ...base, ctrlKey: true }, o, "/")).toBeNull();
    expect(transitionTarget({ ...base, target: "_blank" }, o, "/")).toBeNull();
    expect(transitionTarget({ ...base, href: "/studio" }, o, "/studio")).toBeNull();
    expect(transitionTarget({ ...base, href: "/studio" }, o, "/admin/pages")).toBeNull();
  });
});

describe("polices des textures", () => {
  it("lit les familles next/font via les variables CSS, avec repli", async () => {
    const { FALLBACK_FONTS, readFonts } = await import("./theme");
    expect(readFonts(() => "")).toEqual(FALLBACK_FONTS);
    const vars: Record<string, string> = {
      "--font-display": "'__display_a1b2c3', 'Georgia', 'Times New Roman', serif",
      "--font-mono": "'__mono_d4e5f6', ui-monospace, monospace",
    };
    const f = readFonts((n) => vars[n] ?? "");
    expect(f.display).toContain("__display_a1b2c3");
    expect(f.mono).toContain("__mono_d4e5f6");
    expect(f.text).toBe(FALLBACK_FONTS.text);
    // Une valeur douteuse (injection de syntaxe) est ignorée.
    expect(readFonts(() => "x; } body { color: red").display).toBe(FALLBACK_FONTS.display);
  });
});
