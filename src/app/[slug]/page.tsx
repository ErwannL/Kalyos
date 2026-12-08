import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Markdown from "@/components/Markdown";
import { getPage, getPageSlugs } from "@/lib/content/public";

type Params = { slug: string };

// Pages éditoriales (studio, mentions légales, etc.) lues en base. Les routes statiques de l'application
// (admin, jeux, media, api) sont prioritaires sur ce segment dynamique.
export const revalidate = 60; // ISR (secondes) ; doit être un littéral
export const dynamicParams = true;

export async function generateStaticParams(): Promise<Params[]> {
  return (await getPageSlugs()).map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { slug } = await params;
  const page = await getPage(slug);
  return { title: page?.title ?? "Page introuvable" };
}

export default async function ContentPage({ params }: { params: Promise<Params> }) {
  const { slug } = await params;
  const page = await getPage(slug);
  if (!page) notFound();
  return (
    <article className="section">
      <h1>{page.title}</h1>
      <Markdown>{page.body}</Markdown>
    </article>
  );
}
