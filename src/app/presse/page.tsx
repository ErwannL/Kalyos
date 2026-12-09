import type { Metadata } from "next";
import Link from "next/link";
import Markdown from "@/components/Markdown";
import { STATUT_LABELS } from "@/content/labels";
import { TO_COMPLETE } from "@/lib/content/press";
import { firstParagraph, getPage, getPress } from "@/lib/content/public";
import { getStorage } from "@/lib/media/storage";

export const revalidate = 60; // ISR (secondes) ; doit être un littéral
export const metadata: Metadata = { title: "Presse", description: "Espace presse : présentation du studio, fiches des jeux et kit de presse." };

export default async function PressPage() {
  const [press, studio] = await Promise.all([getPress(), getPage("studio")]);
  const storage = getStorage();
  const intro = press.studioText.trim() || (studio ? firstParagraph(studio.body) : "");
  return (
    <article className="section">
      <h1>Presse</h1>

      <section aria-labelledby="presse-studio">
        <h2 id="presse-studio">Le studio</h2>
        {intro ? <Markdown>{intro}</Markdown> : <p className="prose">{TO_COMPLETE}</p>}
      </section>

      <section aria-labelledby="presse-jeux">
        <h2 id="presse-jeux">Les jeux</h2>
        {press.games.length === 0 ? (
          <p className="prose">Aucun jeu à présenter pour l&apos;instant.</p>
        ) : (
          <ul>
            {press.games.map((g) => (
              <li key={g.id}>
                <h3>
                  <Link href={`/jeux/${g.slug}`}>{g.name}</Link>
                </h3>
                <p>
                  {STATUT_LABELS[g.status]} · {g.genre}
                </p>
                {g.placeholder ? null : <p>{g.pitch}</p>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="presse-kit">
        <h2 id="presse-kit">Kit de presse</h2>
        {press.kit.length === 0 ? (
          <p className="prose">Le kit de presse n&apos;est pas encore disponible.</p>
        ) : (
          <ul>
            {press.kit.map((m) => (
              <li key={m.id}>
                {/* eslint-disable-next-line @next/next/no-img-element -- fichier servi par /media, dimensions inconnues, URL locale ou Blob */}
                <img className="game-cover" src={storage.url(m.storageKey)} alt={m.alt} width={160} loading="lazy" />
                <p>
                  <a href={storage.url(m.storageKey)} download={m.filename}>
                    Télécharger {m.filename}
                  </a>
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="presse-contact">
        <h2 id="presse-contact">Contact presse</h2>
        <Markdown>{press.contact.trim() || TO_COMPLETE}</Markdown>
      </section>
    </article>
  );
}
