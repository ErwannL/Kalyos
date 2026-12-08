import type { Metadata } from "next";
import Link from "next/link";
import { desc } from "drizzle-orm";
import { getDb } from "@/db/client";
import { bugReports } from "@/db/schema";
import { requireUser } from "@/lib/auth/guards";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Bugs (admin)", robots: { index: false, follow: false } };

const fmt = (d: Date) => d.toISOString().replace("T", " ").slice(0, 16) + " UTC";

export default async function AdminBugsPage() {
  await requireUser();
  const rows = await getDb().select().from(bugReports).orderBy(desc(bugReports.createdAt)).limit(200);
  return (
    <section className="admin-card admin-wide">
      <h1>Bugs signalés</h1>
      <p className="admin-actions">
        <Link href="/admin">Tableau de bord</Link>
      </p>
      <p>Signalements Discord enregistrés ici quand Orqea n&apos;est pas configuré ou ne répond pas.</p>
      {rows.length === 0 ? (
        <p>Aucun signalement.</p>
      ) : (
        <ul>
          {rows.map((b) => (
            <li key={b.id}>
              <strong>{b.title}</strong> — {b.gameName} · {b.author} · {fmt(b.createdAt)}
              <pre style={{ whiteSpace: "pre-wrap" }}>{b.description}</pre>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
