import Markdown from "@/components/Markdown";
import { dateFormatter, getDictionary } from "@/i18n";
import type { Lang } from "@/i18n/config";
import { getGameUpdates } from "@/lib/game-updates";

/*
 * Version et nouveautés d'une fiche. Composants serveur à placer sous <Suspense> : la première lecture attend GitHub.
 * Jeu inconnu de GitHub : rien du tout.
 */

const read = async (slug: string) => (await getGameUpdates([slug])).get(slug);
const day = (lang: Lang) => dateFormatter(lang, "Europe/Paris");

export async function VersionFact({ slug, lang }: { slug: string; lang: Lang }) {
  const update = await read(slug);
  if (!update) return null;
  const g = getDictionary(lang).games;
  const date = day(lang).format(update.publishedAt);
  return (
    <div>
      <dt>{update.version ? g.version : g.lastUpdate}</dt>
      <dd>{update.version ? g.versionUpdated(update.version, date) : date}</dd>
    </div>
  );
}

export async function LatestNews({ slug, lang }: { slug: string; lang: Lang }) {
  const latest = (await read(slug))?.history[0];
  if (!latest) return null;
  const g = getDictionary(lang).games;
  return (
    <details className="fiche-news">
      <summary>
        <h2>{g.news}</h2>
        <span>{g.versionName(latest.version)}</span>
      </summary>
      {latest.publishedAt ? <p className="fiche-news-date">{day(lang).format(latest.publishedAt)}</p> : null}
      {latest.title ? (
        <p className="prose" lang="fr">
          {latest.title}
        </p>
      ) : null}
      {latest.notes.trim() ? (
        <Markdown lang={lang} contentLang="fr">
          {latest.notes}
        </Markdown>
      ) : null}
    </details>
  );
}
