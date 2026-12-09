/** Palette du cube, lue dans les variables CSS --color-* (repli : identité « encre / os / vermillon »). */

export type CubePalette = {
  ink: string;
  inkAlt: string;
  bone: string;
  muted: string;
  accent: string;
  phosphor: string;
};

export const FALLBACK_PALETTE: CubePalette = {
  ink: "#0F0E0C",
  inkAlt: "#1A1815",
  bone: "#EDE6D8",
  muted: "#A39B8B",
  accent: "#FF4A1C",
  phosphor: "#B6FF3B",
};

const VARS: Record<keyof CubePalette, string[]> = {
  ink: ["--color-ink", "--color-bg", "--color-background"],
  inkAlt: ["--color-ink-alt", "--color-bg-alt", "--color-surface"],
  bone: ["--color-bone", "--color-fg", "--color-foreground", "--color-text"],
  muted: ["--color-muted", "--color-text-muted"],
  accent: ["--color-accent", "--color-vermilion", "--color-primary"],
  phosphor: ["--color-phosphor", "--color-signal", "--color-accent-2"],
};

const COLOR_RE = /^(#[0-9a-f]{3,8}|rgba?\([^)]*\)|hsla?\([^)]*\))$/i;

/** `read(nom)` renvoie la valeur brute d'une variable CSS (chaîne vide si absente). */
export function readPalette(read: (name: string) => string): CubePalette {
  const out = { ...FALLBACK_PALETTE };
  for (const key of Object.keys(VARS) as (keyof CubePalette)[]) {
    for (const name of VARS[key]) {
      const v = read(name).trim();
      if (COLOR_RE.test(v)) {
        out[key] = v;
        break;
      }
    }
  }
  return out;
}

export function readPaletteFromDocument(): CubePalette {
  const style = getComputedStyle(document.documentElement);
  return readPalette((n) => style.getPropertyValue(n));
}
