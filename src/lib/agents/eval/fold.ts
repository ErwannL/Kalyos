/** Normalisation commune des comparaisons de chaînes (validation des cas et correction). */

/** Minuscules, sans accents, apostrophes et espaces normalisés : base de toutes les comparaisons de chaînes. */
export function fold(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[’‘`´]/g, "'")
    .replace(/[\u00a0\u202f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
