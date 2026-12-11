import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";
import { relaunchAutoAuditAction } from "../actions";
import { requireUser } from "@/lib/auth/guards";
import Markdown from "@/components/Markdown";
import { adminT } from "@/i18n/admin";
import { adminMetadata } from "@/i18n/admin-server";
import { getAudit, listAuditsForRepo, parseReasons } from "@/lib/github-audit";

export const dynamic = "force-dynamic";
export const generateMetadata = adminMetadata((t) => t.githubLinks.title);

const day = (d: Date) => d.toISOString().slice(0, 10);

export default async function AuditDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const g = adminT(user.locale).githubLinks;
  const d = g.detail;
  const { id } = await params;
  const sp = await searchParams;
  const db = getDb();
  const audit = await getAudit(db, id);
  if (!audit) notFound();
  const [history, author] = await Promise.all([
    listAuditsForRepo(db, audit.repo),
    audit.createdBy ? db.select({ name: users.name }).from(users).where(eq(users.id, audit.createdBy)).limit(1) : Promise.resolve([]),
  ]);
  const reasons = parseReasons(audit.reasons);
  const reasonLabel = (code: string) => g.reasonLabels[code as keyof typeof g.reasonLabels] ?? code;
  const a = adminT(user.locale).githubAutoAudit;
  const autoRaw = Array.isArray(sp.auto) ? sp.auto[0] : sp.auto;
  const autoMsg = autoRaw === "ok" ? a.done : autoRaw === "rien" ? a.nothing : autoRaw === "impossible" ? a.failed : null;
  const disabledRaw = Array.isArray(sp.desactives) ? sp.desactives[0] : sp.desactives;
  const disabled = Number.parseInt(disabledRaw ?? "", 10);
  let orqea: URL | null = null;
  try {
    if (audit.orqeaCardUrl) orqea = new URL(audit.orqeaCardUrl);
  } catch {
    orqea = null;
  }
  return (
    <section className="admin-card admin-wide">
      <h1>{d.title(audit.repo)}</h1>
      <p>
        <Link href="/admin/liens-github">{d.back}</Link>
      </p>
      {audit.verdict === "refuse" && disabled > 0 && <p role="status">{g.import.disabled(disabled)}</p>}
      {autoMsg && <p role="status">{autoMsg}</p>}
      <dl>
        <dt>{d.verdict}</dt>
        <dd data-testid="audit-verdict">{d.verdicts[audit.verdict]}</dd>
        <dt>{d.date}</dt>
        <dd>{day(audit.createdAt)}</dd>
        <dt>{d.reasons}</dt>
        <dd>
          {reasons.length === 0 ? (
            d.noReasons
          ) : (
            <ul className="admin-reasons">
              {reasons.map((r, i) => (
                <li key={i}>
                  {reasonLabel(r.code)} : {r.detail}
                </li>
              ))}
            </ul>
          )}
        </dd>
        <dt>{d.commit}</dt>
        <dd>{audit.commitSha ? <code>{audit.commitSha}</code> : "-"}</dd>
        <dt>{d.trigger}</dt>
        <dd>{d.triggers[audit.trigger]}</dd>
        <dt>{d.author}</dt>
        <dd>{author[0]?.name ?? d.authorNone}</dd>
        <dt>{d.orqea}</dt>
        <dd>
          {orqea ? (
            <a href={orqea.href} rel="noopener noreferrer">
              {orqea.href}
            </a>
          ) : (
            "-"
          )}
        </dd>
      </dl>
      <h2>{d.report}</h2>
      {audit.report ? <Markdown contentLang="fr">{audit.report}</Markdown> : <p>{d.reportEmpty}</p>}
      {user.role === "owner" && (
        <form action={relaunchAutoAuditAction}>
          <input type="hidden" name="id" value={audit.id} />
          <p>{a.help}</p>
          <button type="submit">
            {a.relaunch}
          </button>
        </form>
      )}
      <h2>{d.history}</h2>
      <table>
        <caption className="sr-only">{d.historyCaption}</caption>
        <thead>
          <tr>
            <th scope="col">{d.date}</th>
            <th scope="col">{d.verdict}</th>
            <th scope="col">{d.trigger}</th>
            <th scope="col">{d.report}</th>
          </tr>
        </thead>
        <tbody>
          {history.map((h) => (
            <tr key={h.id}>
              <td>{day(h.createdAt)}</td>
              <td>{d.verdicts[h.verdict]}</td>
              <td>{d.triggers[h.trigger]}</td>
              <td>{h.id === audit.id ? d.current : <Link href={`/admin/liens-github/${h.id}`}>{d.open}</Link>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
