import { adminT } from "@/i18n/admin";
import type { Lang } from "@/i18n/config";
import { linePoints, pathFromPoints, ticks } from "@/lib/dashboard/chart-scale";

export interface LineSeries {
  name: string;
  color: string;
  dash?: string;
  values: number[];
}

const W = 640;
const H = 260;
const BOX = { left: 40, right: 624, top: 16, bottom: 216 };

/** Courbes SVG accessibles : résumé en `aria-label`, données équivalentes dans un tableau repliable. */
export function LineChart({ id, title, labels, series, testId, lang }: { id: string; title: string; labels: string[]; series: LineSeries[]; testId?: string; lang: Lang }) {
  const t = adminT(lang);
  const peak = Math.max(0, ...series.flatMap((s) => s.values));
  const grid = ticks(peak);
  const yMax = grid[grid.length - 1]!;
  const summary = t.charts.lineSummary(
    title,
    series.map((s) => t.charts.seriesSummary(s.name, s.values.reduce((a, b) => a + b, 0), Math.max(0, ...s.values))).join(" ; "),
    labels[0] ?? "?",
    labels[labels.length - 1] ?? "?",
  );
  const yOf = (v: number) => BOX.bottom - (v / yMax) * (BOX.bottom - BOX.top);
  const step = Math.max(1, Math.ceil(labels.length / 6));
  return (
    <figure className="chart" data-testid={testId}>
      <figcaption>{title}</figcaption>
      <ul className="chart-legend">
        {series.map((s) => (
          <li key={s.name}>
            <svg width="28" height="10" aria-hidden="true">
              <line x1="0" y1="5" x2="28" y2="5" stroke={s.color} strokeWidth="3" strokeDasharray={s.dash} />
            </svg>{" "}
            {s.name}
          </li>
        ))}
      </ul>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={summary} className="chart-svg">
        {grid.map((v) => (
          <g key={v}>
            <line x1={BOX.left} x2={BOX.right} y1={yOf(v)} y2={yOf(v)} stroke="#3a4673" strokeWidth="1" />
            <text x={BOX.left - 6} y={yOf(v) + 4} textAnchor="end" fontSize="11" fill="#c3cae6">
              {v}
            </text>
          </g>
        ))}
        {labels.map((l, i) =>
          i % step === 0 || i === labels.length - 1 ? (
            <text key={l} x={BOX.left + (i / Math.max(1, labels.length - 1)) * (BOX.right - BOX.left)} y={BOX.bottom + 18} textAnchor="middle" fontSize="11" fill="#c3cae6">
              {l.slice(5)}
            </text>
          ) : null,
        )}
        {series.map((s) => (
          <path key={s.name} d={pathFromPoints(linePoints(s.values, BOX, yMax))} fill="none" stroke={s.color} strokeWidth="2.5" strokeDasharray={s.dash} strokeLinejoin="round" className="chart-line" />
        ))}
      </svg>
      <details>
        <summary>{t.charts.dataOf(title)}</summary>
        <table data-testid={testId ? `${testId}-table` : undefined}>
          <caption className="sr-only">{title}</caption>
          <thead>
            <tr>
              <th scope="col">{t.charts.day}</th>
              {series.map((s) => (
                <th key={s.name} scope="col">
                  {s.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {labels.map((l, i) => (
              <tr key={`${id}-${l}`}>
                <th scope="row">{l}</th>
                {series.map((s) => (
                  <td key={s.name}>{s.values[i]}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
