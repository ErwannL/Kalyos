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

/** Familles de polices des textures (valeurs de `font-family` prêtes à l'emploi dans `ctx.font`). */
export type CubeFonts = {
  /** Fraunces 900 italique : titres. */
  display: string;
  /** Fraunces 400 : texte courant. */
  text: string;
  /** JetBrains Mono : étiquettes. */
  mono: string;
};

export const FALLBACK_FONTS: CubeFonts = {
  display: 'Georgia, "Times New Roman", serif',
  text: 'Georgia, "Times New Roman", serif',
  mono: 'ui-monospace, Menlo, Consolas, monospace',
};

/** `read(nom)` renvoie la valeur d'une variable CSS ; `--font-*` est posée par next/font (nom de famille généré + repli). */
export function readFonts(read: (name: string) => string): CubeFonts {
  const pick = (name: string, fallback: string) => {
    const v = read(name).trim();
    return v && /^[\w\s"',.\-]+$/.test(v) ? v : fallback;
  };
  return {
    display: pick("--font-display", FALLBACK_FONTS.display),
    text: pick("--font-text", FALLBACK_FONTS.text),
    mono: pick("--font-mono", FALLBACK_FONTS.mono),
  };
}

/**
 * Lit les familles réelles via les variables CSS, charge les graisses utilisées par les textures puis attend
 * `document.fonts.ready` : à appeler avant de dessiner. Ne bloque jamais plus de `timeoutMs` (repli sur les polices de secours).
 */
export async function loadCubeFonts(timeoutMs = 4000): Promise<CubeFonts> {
  const style = getComputedStyle(document.documentElement);
  const fonts = readFonts((n) => style.getPropertyValue(n));
  if (!document.fonts) return fonts;
  const loading = Promise.all([
    document.fonts.load(`italic 900 64px ${fonts.display}`),
    document.fonts.load(`400 32px ${fonts.text}`),
    document.fonts.load(`400 32px ${fonts.mono}`),
    document.fonts.load(`700 32px ${fonts.mono}`),
  ]).then(() => document.fonts.ready);
  await Promise.race([loading, new Promise((r) => setTimeout(r, timeoutMs))]).catch(() => undefined);
  return fonts;
}
