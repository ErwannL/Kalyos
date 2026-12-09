import Link from "next/link";
import { desc } from "drizzle-orm";
import { getDb } from "@/db/client";
import { bugReports } from "@/db/schema";
import { requireUser } from "@/lib/auth/guards";
import { adminT } from "@/i18n/admin";
import { adminMetadata } from "@/i18n/admin-server";

export const dynamic = "force-dynamic";
export const generateMetadata = adminMetadata((t) => t.meta.bugs);

const fmt = (d: Date) => d.toISOString().replace("T", " ").slice(0, 16) + " UTC";

export default async function AdminBugsPage() {
  const user = await requireUser();
  const t = adminT(user.locale);
  const rows = await getDb().select().from(bugReports).orderBy(desc(bugReports.createdAt)).limit(200);
  return (
    <section className="admin-card admin-wide">
      <h1>{t.bugs.title}</h1>
      <p className="admin-actions">
        <Link href="/admin">{t.common.dashboard}</Link>
      </p>
      <p>{t.bugs.intro}</p>
      {rows.length === 0 ? (
        <p>{t.bugs.none}</p>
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
