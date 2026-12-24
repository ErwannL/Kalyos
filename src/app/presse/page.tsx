import type { Metadata } from "next";
import Markdown from "@/components/Markdown";
import FrenchOnlyNotice from "@/components/FrenchOnlyNotice";
import { getT } from "@/i18n/server";
import { isContactToComplete } from "@/lib/content/press";
import { firstParagraph, getPage, getPress } from "@/lib/content/public";
import { getStorage } from "@/lib/media/storage";
import { externalGameUrl } from "@/lib/content/game-links";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t.press.title, description: t.meta.pressDescription };
}

export default async function PressPage() {
  const { lang, t } = await getT();
  const p = t.press;
  const [press, studio] = await Promise.all([getPress(), getPage("studio")]);
  const storage = getStorage();
  const intro = press.studioText.trim() || (studio ? firstParagraph(studio.body) : "");
  return (
    <article className="section">
      <h1>{p.title}</h1>
      <FrenchOnlyNotice lang={lang} />

      <section aria-labelledby="presse-studio">
        <h2 id="presse-studio">{p.studio}</h2>
        {intro ? (
          <Markdown lang={lang} contentLang="fr">
            {intro}
          </Markdown>
        ) : (
          <p className="prose">{p.toComplete}</p>
        )}
      </section>

      <section aria-labelledby="presse-jeux">
        <h2 id="presse-jeux">{p.games}</h2>
        {press.games.length === 0 ? (
          <p className="prose">{p.noGames}</p>
        ) : (
          <ul>
            {press.games.map((g) => {
              // Fiche du jeu : son propre site (Kalyos n'a plus de page par jeu) ; un projet provisoire n'a pas de lien.
              const url = externalGameUrl(g.externalUrl);
              return (
                <li key={g.id}>
                  <h3>
                    {url ? (
                      <a href={url} rel="noopener noreferrer">
                        {g.name}
                      </a>
                    ) : (
                      g.name
                    )}
                  </h3>
                  <p>
                    {t.status[g.status]} · <span lang="fr">{g.genre}</span>
                  </p>
                  {g.placeholder ? null : <p lang="fr">{g.pitch}</p>}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="presse-kit">
        <h2 id="presse-kit">{p.kit}</h2>
        {press.kit.length === 0 ? (
          <p className="prose">{p.noKit}</p>
        ) : (
          <ul>
            {press.kit.map((m) => (
              <li key={m.id}>
                {/* eslint-disable-next-line @next/next/no-img-element -- fichier servi par /media, dimensions inconnues, URL locale ou Blob */}
                <img className="game-cover" src={storage.url(m.storageKey)} alt={m.alt} width={160} loading="lazy" />
                <p>
                  <a href={storage.url(m.storageKey)} download={m.filename}>
                    {p.download(m.filename)}
                  </a>
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="presse-contact">
        <h2 id="presse-contact">{p.contact}</h2>
        {!isContactToComplete(press.contact) ? (
          <Markdown lang={lang} contentLang="fr">
            {press.contact}
          </Markdown>
        ) : (
          <p className="prose">{p.noContact}</p>
        )}
      </section>
    </article>
  );
}
