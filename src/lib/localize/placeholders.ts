/**
 * Placeholders Unreal à préserver : `{0}`, `{Name}`, `{Count}|plural(one=…,other=…)` (le jeton `{…}` est vérifié),
 * balises RichText `<Name>`, `<Name attr="x">` et `</>`.
 */
const PLACEHOLDER_RE = /\{[^{}\r\n]*\}|<\/>|<\/?[A-Za-z][\w.]*(?:\s[^<>]*)?>/g;

export function extractPlaceholders(text: string): string[] {
  return text.match(PLACEHOLDER_RE) ?? [];
}

/** Les mêmes placeholders (en même nombre) doivent figurer dans la source et dans la cible, dans n'importe quel ordre. */
export function checkPlaceholders(source: string, target: string): { ok: true } | { ok: false; missing: string[]; extra: string[] } {
  const count = (list: string[]): Map<string, number> => {
    const m = new Map<string, number>();
    for (const p of list) m.set(p, (m.get(p) ?? 0) + 1);
    return m;
  };
  const src = count(extractPlaceholders(source));
  const tgt = count(extractPlaceholders(target));
  const missing: string[] = [];
  const extra: string[] = [];
  for (const [p, n] of src) for (let i = tgt.get(p) ?? 0; i < n; i++) missing.push(p);
  for (const [p, n] of tgt) for (let i = src.get(p) ?? 0; i < n; i++) extra.push(p);
  return missing.length === 0 && extra.length === 0 ? { ok: true } : { ok: false, missing, extra };
}
