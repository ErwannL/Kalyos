import { adminT } from "@/i18n/admin";
import type { Lang } from "@/i18n/config";
import { barLayout, ticks } from "@/lib/dashboard/chart-scale";

const W = 640;
const H = 260;
const BOX = { left: 40, right: 624, top: 16, bottom: 200 };

/** Barres SVG accessibles : résumé en `aria-label`, données équivalentes dans un tableau repliable. */
export function BarChart({
  title,
  items,
  color = "#8ab4ff",
  testId,
  valueLabel,
  lang,
}: {
  title: string;
  items: { label: string; value: number }[];
  color?: string;
  testId?: string;
  /** Libellé de la colonne des valeurs (défaut : « Rapports »). */
  valueLabel?: string;
  lang: Lang;
}) {
  const t = adminT(lang);
  const grid = ticks(Math.max(0, ...items.map((i) => i.value)));
  const yMax = grid[grid.length - 1]!;
  const bars = barLayout(
    items.map((i) => i.value),
    BOX,
    yMax,
  );
  const yOf = (v: number) => BOX.bottom - (v / yMax) * (BOX.bottom - BOX.top);
  const total = items.reduce((a, b) => a + b.value, 0);
  const summary = t.charts.barSummary(title, total, items.map((i) => `${i.label} : ${i.value}`).join(", "));
  return (
    <figure className="chart" data-testid={testId}>
      <figcaption>{title}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={summary} className="chart-svg">
        {grid.map((v) => (
          <g key={v}>
            <line x1={BOX.left} x2={BOX.right} y1={yOf(v)} y2={yOf(v)} stroke="#3a4673" strokeWidth="1" />
            <text x={BOX.left - 6} y={yOf(v) + 4} textAnchor="end" fontSize="11" fill="#c3cae6">
              {v}
            </text>
          </g>
        ))}
        {bars.map((b, i) => (
          <g key={items[i]!.label}>
            <rect x={b.x} y={b.y} width={b.width} height={b.height} fill={color} className="chart-bar" />
            <text x={b.x + b.width / 2} y={BOX.bottom + 16} textAnchor="middle" fontSize="11" fill="#c3cae6">
              {items[i]!.label.length > 12 ? `${items[i]!.label.slice(0, 11)}…` : items[i]!.label}
            </text>
          </g>
        ))}
      </svg>
      <details>
        <summary>{t.charts.dataOf(title)}</summary>
        <table data-testid={testId ? `${testId}-table` : undefined}>
          <caption className="sr-only">{title}</caption>
          <thead>
            <tr>
              <th scope="col">{t.charts.version}</th>
              <th scope="col">{valueLabel ?? t.charts.reports}</th>
            </tr>
          </thead>
          <tbody>
            {items.map((i) => (
              <tr key={i.label}>
                <th scope="row">{i.label}</th>
                <td>{i.value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
