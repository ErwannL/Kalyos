import ReactMarkdown from "react-markdown";
import { isFrOnlyPath, localizePath, type Lang } from "@/i18n/config";
import type { Source } from "@/lib/agents/core/protocol";
import { isAllowedLink, isInternalPath } from "./links";

/**
 * Markdown d'une réponse de l'assistant. Pas de rehype-raw : le HTML brut est affiché en texte.
 * Politique de liens (docs/agents.md section 12) : chemin interne ou URL d'une source du message ; tout autre lien
 * est rendu comme du texte, sans `href`. Les images ne sont jamais chargées (aucune ressource externe, CSP).
 */
export default function AgentMarkdown({ children, lang, sources }: { children: string; lang: Lang; sources: readonly Source[] }) {
  return (
    <div className="markdown agent-prose">
      <ReactMarkdown
        components={{
          a({ href, children: content }) {
            if (!isAllowedLink(href, sources) || !href) return <span className="agent-link-text">{content}</span>;
            if (isInternalPath(href)) {
              return <a href={isFrOnlyPath(href) ? href : localizePath(lang, href)}>{content}</a>;
            }
            return (
              <a href={href} target="_blank" rel="noopener noreferrer">
                {content}
              </a>
            );
          },
          img({ alt }) {
            return alt ? <span className="agent-link-text">{alt}</span> : null;
          },
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
