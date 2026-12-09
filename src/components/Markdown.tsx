import ReactMarkdown from "react-markdown";
import { isFrOnlyPath, localizePath, type Lang } from "@/i18n/config";

/**
 * Rendu Markdown sûr : pas de rehype-raw, donc le HTML brut est échappé (affiché en texte) et
 * react-markdown neutralise les URL `javascript:`.
 * `lang` : sur `/en`, les liens internes du contenu (`/jeux`) gardent le préfixe de langue (`/en/jeux`).
 * `contentLang` : langue du texte lui-même, pour l'attribut `lang` (le contenu saisi dans l'admin est en français).
 */
export default function Markdown({ children, lang, contentLang }: { children: string; lang?: Lang; contentLang?: Lang }) {
  return (
    <div className="prose markdown" lang={contentLang}>
      <ReactMarkdown
        components={{
          a({ href, children: content }) {
            const internal = lang && href && href.startsWith("/") && !href.startsWith("//") && !isFrOnlyPath(href);
            return (
              <a href={internal ? localizePath(lang, href) : href}>
                {content}
              </a>
            );
          },
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
