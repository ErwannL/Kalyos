import Link from "next/link";
import { requireUser } from "@/lib/auth/guards";
import {
  AscendryaError,
  PREREG_LANGS,
  getAscendryaClient,
  type AscendryaPreregistrations,
  type AscendryaStats,
  type PreregLang,
} from "@/lib/ascendrya/client";
import { getDb } from "@/db/client";
import { recordAscendryaView } from "@/lib/audit";
import { maskEmail } from "@/lib/ascendrya/mask";
import { adminT } from "@/i18n/admin";
import { adminMetadata } from "@/i18n/admin-server";

export const dynamic = "force-dynamic";
export const generateMetadata = adminMetadata((t) => t.meta.ascendrya);

const PAGE_SIZE = 50;

function parseLang(v: string | string[] | undefined): PreregLang | undefined {
  const s = Array.isArray(v) ? v[0] : v;
  return (PREREG_LANGS as readonly string[]).includes(s ?? "") ? (s as PreregLang) : undefined;
}
function parsePage(v: string | string[] | undefined): number {
  const n = Number(Array.isArray(v) ? v[0] : v);
  return Number.isInteger(n) && n >= 1 && n <= 100000 ? n : 1;
}
function href(lang: PreregLang | undefined, page: number): string {
  const q = new URLSearchParams();
  if (lang) q.set("lang", lang);
  if (page > 1) q.set("page", String(page));
  const s = q.toString();
  return s ? `/admin/ascendrya?${s}` : "/admin/ascendrya";
}
function fmtDate(v: string | number | null | undefined): string {
  if (v === null || v === undefined || v === "") return "";
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? String(v) : d.toISOString().slice(0, 10);
}

export default async function AscendryaPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const t = adminT(user.locale);
  const a18 = t.ascendrya;
  const langLabels: Record<PreregLang, string> = { fr: a18.french, en: a18.english, unknown: a18.unknown };
  const sp = await searchParams;
  const lang = parseLang(sp.lang);
  const page = parsePage(sp.page);

  let stats: AscendryaStats | null = null;
  let prereg: AscendryaPreregistrations | null = null;
  let errorCode: string | null = null;
  try {
    const client = getAscendryaClient();
    [stats, prereg] = await Promise.all([
      client.stats(),
      client.preregistrations({ limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE, lang }),
    ]);
  } catch (e) {
    errorCode = e instanceof AscendryaError ? e.code : "unavailable";
    if (!(e instanceof AscendryaError)) console.error("Ascendrya : erreur inattendue", e instanceof Error ? e.name : "inconnue");
  }

  const clear = user.role === "owner";
  if (clear && prereg) {
    // Les adresses en clair ne sont affichées qu'une fois la consultation journalisée.
    try {
      await recordAscendryaView(getDb(), user, { rowCount: prereg.items.length, page, lang });
    } catch {
      console.error("Journal : écriture impossible");
      prereg = null;
      errorCode = "audit_unavailable";
    }
  }
  const pages = prereg ? Math.max(1, Math.ceil(prereg.matching / PAGE_SIZE)) : 1;

  return (
    <section className="admin-card admin-wide">
      <h1>{a18.title}</h1>
      <p className="admin-actions">
        <Link href="/admin">{t.common.dashboard}</Link>
      </p>
      {errorCode && (
        <p role="alert" className="admin-error">
          {a18.errors[errorCode] ?? a18.errors.unavailable}
        </p>
      )}
      {stats && prereg && (
        <>
          <h2>{a18.keyFigures}</h2>
          <dl className="admin-stats">
            <div><dt>{a18.prereg}</dt><dd data-testid="stat-total">{stats.preregistrations}</dd></div>
            <div><dt>{a18.prereg7d}</dt><dd data-testid="stat-7d">{stats.preregistrations7d}</dd></div>
            <div><dt>{a18.french}</dt><dd>{prereg.byLang.fr}</dd></div>
            <div><dt>{a18.english}</dt><dd>{prereg.byLang.en}</dd></div>
            <div><dt>{a18.unknownLang}</dt><dd>{prereg.byLang.unknown}</dd></div>
            <div><dt>{a18.accounts}</dt><dd>{stats.accounts}</dd></div>
            <div><dt>{a18.active24h}</dt><dd>{stats.active24h}</dd></div>
            <div><dt>{a18.active7d}</dt><dd>{stats.active7d}</dd></div>
          </dl>

          <h2>{a18.prereg}</h2>
          {!clear && <p>{a18.masked}</p>}
          <nav aria-label={a18.langFilter} className="admin-actions">
            <Link href={href(undefined, 1)} aria-current={!lang ? "page" : undefined}>{t.common.allFeminine}</Link>
            {PREREG_LANGS.map((l) => (
              <Link key={l} href={href(l, 1)} aria-current={lang === l ? "page" : undefined}>
                {langLabels[l]}
              </Link>
            ))}
          </nav>
          <table>
            <caption className="sr-only">{a18.caption}</caption>
            <thead>
              <tr>
                <th scope="col">{t.common.email}</th>
                <th scope="col">{a18.language}</th>
                <th scope="col">{a18.consent}</th>
              </tr>
            </thead>
            <tbody>
              {prereg.items.map((it, i) => (
                <tr key={`${page}-${i}`}>
                  <td>{clear ? it.email : maskEmail(it.email)}</td>
                  <td>{langLabels[(PREREG_LANGS as readonly string[]).includes(it.lang ?? "") ? (it.lang as PreregLang) : "unknown"]}</td>
                  <td>{fmtDate(it.consentAt)}{it.consentVersion ? ` (${it.consentVersion})` : ""}</td>
                </tr>
              ))}
              {prereg.items.length === 0 && (
                <tr><td colSpan={3}>{a18.none}</td></tr>
              )}
            </tbody>
          </table>
          <p className="admin-actions">
            {page > 1 && <Link href={href(lang, page - 1)}>{t.common.previousPage}</Link>}
            <span>{a18.results(page, pages, prereg.matching)}</span>
            {page < pages && <Link href={href(lang, page + 1)}>{t.common.nextPage}</Link>}
          </p>
        </>
      )}
    </section>
  );
}
