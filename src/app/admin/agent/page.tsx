import Link from "next/link";
import { requireUser } from "@/lib/auth/guards";
import { adminT } from "@/i18n/admin";
import { adminMetadata } from "@/i18n/admin-server";
import AdminAgentPanel from "./AdminAgentPanel";

export const dynamic = "force-dynamic";
export const generateMetadata = adminMetadata((t) => t.meta.agent);

export default async function AdminAgentPage() {
  // Owner et editor ont tous deux accès à l'agent.
  const user = await requireUser();
  const lang = user.locale;
  const t = adminT(lang);
  const a = t.agent;
  const s = a.suggestions;

  return (
    <section className="admin-card admin-wide" data-tour="admin-agent">
      <h1>{a.title}</h1>
      <p className="admin-actions">
        <Link href="/admin">{t.common.dashboard}</Link>
      </p>
      <p>{a.intro}</p>
      <p>
        <Link href="/admin/historique">{a.historyLink}</Link>
      </p>
      <AdminAgentPanel lang={lang} suggestionsTitle={a.suggestionsTitle} suggestions={[s.banner, s.prereg, s.crashes, s.draft]} notConnected={a.notConnected} />
    </section>
  );
}
