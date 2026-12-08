import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { requireUser } from "@/lib/auth/guards";
import { getPageById } from "@/lib/content/pages";
import PageForm from "../PageForm";

export const metadata: Metadata = { title: "Éditer une page", robots: { index: false, follow: false } };

export default async function EditPagePage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const { id } = await params;
  const page = await getPageById(getDb(), id);
  if (!page) notFound();
  return (
    <section className="admin-card">
      <h1>Éditer {page.title}</h1>
      <p>
        <Link href="/admin/pages">Retour aux pages</Link>
      </p>
      <PageForm page={page} />
    </section>
  );
}
