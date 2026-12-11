import { adminT } from "@/i18n/admin";
import type { Lang } from "@/i18n/config";
import type { ChartCard } from "@/lib/agents/admin/tools/stats";

// Espace de dessin fixe (mis à l'échelle par le viewBox : 360 px de large ou moins, sans défilement horizontal).
const W = 360;
const H = 170;
const BOX = { left: 30, right: 352, top: 14, bottom: 140 };
/** Écart minimal entre deux étiquettes de l'axe, en unités du viewBox (une date « 12-09 » en occupe ~30). */
const LABEL_GAP = 44;

/** Rythme d'affichage des étiquettes : une sur `step`, pour qu'elles ne se chevauchent jamais. */
export function labelStep(count: number): number {
  const slots = Math.max(1, Math.floor((BOX.right - BOX.left) / LABEL_GAP));
  return Math.max(1, Math.ceil(count / slots));
}

/**
 * Graphique en barres d'une carte « chart » de l'agent. SVG en ligne, sans dépendance : une seule teinte (le signal de
 * la charte), grille discrète, texte dans les encres de texte. Le résumé est dans `aria-label`, les valeurs exactes dans
 * un tableau repliable. Sans animation.
 */
export default function ChartCardView({ card, lang }: { card: ChartCard; lang: Lang }) {
  const c = adminT(lang).agent.chart;
  const { points } = card;
  const total = points.reduce((a, p) => a + p.value, 0);
  const max = points.reduce((a, p) => Math.max(a, p.value), 0);
  const yMax = Math.max(1, max); // tout à zéro : pas de division par zéro, les barres restent plates
  const plotW = BOX.right - BOX.left;
  const plotH = BOX.bottom - BOX.top;
  const slot = plotW / Math.max(1, points.length);
  const barW = Math.max(1, slot * 0.7);
  const step = labelStep(points.length);
  const yOf = (v: number) => BOX.bottom - (Math.max(0, v) / yMax) * plotH;

  return (
    <figure className="chart" data-testid="chart-card">
      <figcaption>{card.title}</figcaption>
      <p>
        {c.total} : <strong>{total}</strong> {card.unit} · {c.max} : <strong>{max}</strong>
        <br />
        {c.period} : {card.period}
      </p>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={c.summary(card.title, total, max, card.unit, card.period)} className="chart-svg">
        {[0, yMax].map((v) => (
          <g key={v}>
            <line x1={BOX.left} x2={BOX.right} y1={yOf(v)} y2={yOf(v)} stroke="var(--rule)" strokeWidth="1" />
            <text x={BOX.left - 4} y={yOf(v) + 4} textAnchor="end" fontSize="10" fill="var(--bone-3)">
              {v}
            </text>
          </g>
        ))}
        {points.map((p, i) => {
          const x = BOX.left + i * slot + (slot - barW) / 2;
          const y = yOf(p.value);
          return (
            <g key={`${p.label}-${i}`}>
              <rect data-testid="chart-bar" x={x} y={y} width={barW} height={BOX.bottom - y} fill="var(--signal)" />
              {i % step === 0 && (
                <text data-testid="chart-label" x={x + barW / 2} y={BOX.bottom + 15} textAnchor="middle" fontSize="10" fill="var(--bone-3)">
                  {p.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <details>
        <summary>{c.dataOf(card.title)}</summary>
        <table data-testid="chart-card-table">
          <caption className="sr-only">{card.title}</caption>
          <thead>
            <tr>
              <th scope="col">{c.day}</th>
              <th scope="col">{card.unit}</th>
            </tr>
          </thead>
          <tbody>
            {points.map((p, i) => (
              <tr key={`${p.label}-${i}`}>
                <th scope="row">{p.label}</th>
                <td>{p.value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
