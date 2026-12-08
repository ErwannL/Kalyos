import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/auth/guards";
import PageForm from "../PageForm";

export const metadata: Metadata = { title: "Nouvelle page", robots: { index: false, follow: false } };

export default async function NewPagePage() {
  await requireUser();
  return (
    <section className="admin-card">
      <h1>Nouvelle page</h1>
      <p>
        <Link href="/admin/pages">Retour aux pages</Link>
      </p>
      <PageForm />
    </section>
  );
}
