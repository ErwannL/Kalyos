import ReactMarkdown from "react-markdown";

/**
 * Rendu Markdown sûr : pas de rehype-raw, donc le HTML brut est échappé (affiché en texte) et
 * react-markdown neutralise les URL `javascript:`.
 */
export default function Markdown({ children }: { children: string }) {
  return (
    <div className="prose markdown">
      <ReactMarkdown>{children}</ReactMarkdown>
    </div>
  );
}
