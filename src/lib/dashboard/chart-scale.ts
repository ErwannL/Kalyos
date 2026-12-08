// Fonctions d'échelle des graphiques SVG maison (pures, sans dépendance).

/** Échelle linéaire : projette `domain` sur `range` (valeurs hors domaine non bornées). */
export function linearScale(domain: [number, number], range: [number, number]): (v: number) => number {
  const [d0, d1] = domain;
  const [r0, r1] = range;
  if (d0 === d1) return () => (r0 + r1) / 2;
  return (v) => r0 + ((v - d0) / (d1 - d0)) * (r1 - r0);
}

/** Plus petit « beau » maximum (1, 2, 5 × 10^n) ≥ `max`. Toujours ≥ 1 pour éviter un axe plat. */
export function niceMax(max: number): number {
  if (!Number.isFinite(max) || max <= 1) return 1;
  const pow = 10 ** Math.floor(Math.log10(max));
  for (const m of [1, 2, 5, 10]) {
    if (m * pow >= max) return m * pow;
  }
  return 10 * pow;
}

/** Graduations entières de 0 à `niceMax`, au plus `count + 1` valeurs. */
export function ticks(max: number, count = 4): number[] {
  const top = niceMax(max);
  const step = Math.max(1, Math.ceil(top / count));
  const out: number[] = [];
  for (let v = 0; v < top; v += step) out.push(v);
  out.push(top);
  return out;
}

export interface Point {
  x: number;
  y: number;
}

/** Points d'une courbe : x réparti uniformément, y selon l'échelle verticale. */
export function linePoints(values: number[], box: { left: number; right: number; top: number; bottom: number }, yMax: number): Point[] {
  const sx = linearScale([0, Math.max(1, values.length - 1)], [box.left, box.right]);
  const sy = linearScale([0, yMax], [box.bottom, box.top]);
  return values.map((v, i) => ({ x: round(sx(i)), y: round(sy(v)) }));
}

export function pathFromPoints(points: Point[]): string {
  return points.map((p, i) => `${i === 0 ? "M" : "L"}${p.x} ${p.y}`).join(" ");
}

export interface Bar {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Barres verticales : bandes égales avec un espacement (`padding`, fraction de la bande). */
export function barLayout(values: number[], box: { left: number; right: number; top: number; bottom: number }, yMax: number, padding = 0.25): Bar[] {
  const n = values.length;
  if (n === 0) return [];
  const band = (box.right - box.left) / n;
  const width = band * (1 - padding);
  const sy = linearScale([0, yMax], [box.bottom, box.top]);
  return values.map((v, i) => {
    const y = sy(Math.max(0, v));
    return { x: round(box.left + i * band + (band - width) / 2), y: round(y), width: round(width), height: round(box.bottom - y) };
  });
}

const round = (n: number) => Math.round(n * 100) / 100;
