import type { Block } from "@/lib/dashboard";
import type { AgentFeedbackBlock as FeedbackData } from "@/lib/dashboard/agent-feedback";
import type { AgentDictionary } from "@/i18n/agent-fr";
import type { Lang } from "@/i18n/config";

const day = (iso: string) => iso.slice(0, 10);

/**
 * Présentation seule. Les questions et réponses viennent de visiteurs : elles sont rendues comme enfants texte de React
 * (échappées), jamais en HTML ni en Markdown, jamais en lien.
 */
export function AgentFeedbackView({ result, t, lang }: { result: Block<FeedbackData>; t: AgentDictionary["adminFeedback"]; lang: Lang }) {
  return (
    <section aria-labelledby="b-agent-feedback" data-testid="block-agent-feedback" lang={lang}>
      <h3 id="b-agent-feedback">{t.title}</h3>
      <p><small>{t.period}</small></p>
      {!result.ok ? (
        <p role="alert" className="admin-error">{t.unavailable}</p>
      ) : (
        <>
          {result.data.total === 0 ? (
            <p data-testid="agent-feedback-empty">{t.empty}</p>
          ) : (
            <dl className="admin-stats">
              <div><dt>{t.useful}</dt><dd data-testid="agent-feedback-up">{result.data.up}</dd></div>
              <div><dt>{t.notUseful}</dt><dd data-testid="agent-feedback-down">{result.data.down}</dd></div>
              <div><dt>{t.rate}</dt><dd data-testid="agent-feedback-rate">{result.data.usefulPercent} %</dd></div>
            </dl>
          )}
          <h4>{t.recentTitle}</h4>
          <table data-testid="agent-feedback-recent">
            <thead><tr><th scope="col">{t.colQuestion}</th><th scope="col">{t.colAnswer}</th><th scope="col">{t.colDate}</th></tr></thead>
            <tbody>
              {result.data.recentDown.map((d, i) => (
                <tr key={i}>
                  <td>{d.question}</td>
                  <td>{d.answer}</td>
                  <td><time dateTime={d.at}>{day(d.at)}</time></td>
                </tr>
              ))}
              {result.data.recentDown.length === 0 && <tr><td colSpan={3}>{t.recentNone}</td></tr>}
            </tbody>
          </table>
          <h4>{t.topTitle}</h4>
          <table data-testid="agent-feedback-top">
            <thead><tr><th scope="col">{t.colQuestion}</th><th scope="col">{t.colCount}</th></tr></thead>
            <tbody>
              {result.data.topQuestions.map((q, i) => (
                <tr key={i}>
                  <td>{q.question}</td>
                  <td>{q.count}</td>
                </tr>
              ))}
              {result.data.topQuestions.length === 0 && <tr><td colSpan={2}>{t.topNone}</td></tr>}
            </tbody>
          </table>
        </>
      )}
    </section>
  );
}

