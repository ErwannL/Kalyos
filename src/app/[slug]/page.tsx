import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import FrenchOnlyNotice from "@/components/FrenchOnlyNotice";
import Markdown from "@/components/Markdown";
import StudioMembers from "@/components/StudioMembers";
import { isLegalPath, localizePath } from "@/i18n/config";
import { getT } from "@/i18n/server";
import { gameShortcut } from "@/lib/content/game-links";
import { getGame, getPage } from "@/lib/content/public";
import { siteUrl } from "@/lib/subscriptions/emails";

type Params = { slug: string };

// Pages éditoriales (studio, mentions légales, etc.) lues en base, et adresse courte d'un jeu (`/ascendrya` mène à son site). Les routes statiques de l'application
// (admin, jeux, media, api) sont prioritaires sur ce segment dynamique.
// Rendu à la demande uniquement (pas de generateStaticParams ni de revalidate) : voir dynamic-rendering.test.ts.
export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { slug } = await params;
  const { t } = await getT();
  const page = await getPage(slug);
  return { title: page?.title ?? t.meta.notFoundTitle };
}

export default async function ContentPage({ params }: { params: Promise<Params> }) {
  const { slug } = await params;
  const { lang, t } = await getT();
  const page = await getPage(slug);
  if (!page) {
    const site = gameShortcut(slug, (await getGame(slug))?.externalUrl, siteUrl());
    if (site) redirect(site);
    notFound();
  }
  const legal = isLegalPath(slug);
  return (
    <article className="section">
      {/* Contenu saisi dans l'admin : en français seulement. Sur /en, un avis le signale (texte juridique : renvoi vers la page française). */}
      {lang === "en" && legal ? (
        <p className="french-only-notice" role="note">
          {t.language.legalNotice} <a href={localizePath("fr", `/${slug}`)}>{t.language.legalNoticeLink}</a>
        </p>
      ) : (
        <FrenchOnlyNotice lang={lang} />
      )}
      <div lang="fr">
        <h1>{page.title}</h1>
        <Markdown lang={legal ? undefined : lang}>{page.body}</Markdown>
      </div>
      {slug === "studio" && <StudioMembers t={t} />}
    </article>
  );
}
