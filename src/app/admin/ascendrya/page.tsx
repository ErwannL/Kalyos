import type { Metadata } from "next";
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

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Ascendrya (admin)", robots: { index: false, follow: false } };

const PAGE_SIZE = 50;
const LANG_LABELS: Record<PreregLang, string> = { fr: "Français", en: "Anglais", unknown: "Inconnue" };

const ERROR_MESSAGES: Record<string, string> = {
  not_configured:
    "L'intégration Ascendrya n'est pas configurée : renseignez ASCENDRYA_ADMIN_USERNAME et ASCENDRYA_ADMIN_PASSWORD (voir le README).",
  invalid_credentials: "Ascendrya a refusé les identifiants du compte dédié. Vérifiez les secrets du déploiement.",
  must_change_password:
    "Le compte dédié doit d'abord changer son mot de passe depuis l'admin d'Ascendrya, puis les secrets doivent être mis à jour.",
  rate_limited: "Ascendrya limite les tentatives de connexion. Réessayez dans quelques minutes.",
  audit_unavailable:
    "Le journal des consultations est indisponible : les adresses en clair ne sont pas affichées. Réessayez plus tard.",
  unavailable: "Ascendrya est momentanément indisponible. Réessayez plus tard.",
  invalid_response: "Ascendrya a renvoyé une réponse inattendue.",
};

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
      <h1>Ascendrya</h1>
      <p className="admin-actions">
        <Link href="/admin">Tableau de bord</Link>
      </p>
      {errorCode && (
        <p role="alert" className="admin-error">
          {ERROR_MESSAGES[errorCode] ?? ERROR_MESSAGES.unavailable}
        </p>
      )}
      {stats && prereg && (
        <>
          <h2>Chiffres clés</h2>
          <dl className="admin-stats">
            <div><dt>Préinscriptions</dt><dd data-testid="stat-total">{stats.preregistrations}</dd></div>
            <div><dt>Préinscriptions (7 jours)</dt><dd data-testid="stat-7d">{stats.preregistrations7d}</dd></div>
            <div><dt>Français</dt><dd>{prereg.byLang.fr}</dd></div>
            <div><dt>Anglais</dt><dd>{prereg.byLang.en}</dd></div>
            <div><dt>Langue inconnue</dt><dd>{prereg.byLang.unknown}</dd></div>
            <div><dt>Comptes joueurs</dt><dd>{stats.accounts}</dd></div>
            <div><dt>Actifs (24 h)</dt><dd>{stats.active24h}</dd></div>
            <div><dt>Actifs (7 jours)</dt><dd>{stats.active7d}</dd></div>
          </dl>

          <h2>Préinscriptions</h2>
          {!clear && <p>Les adresses e-mail sont masquées pour votre rôle.</p>}
          <nav aria-label="Filtre de langue" className="admin-actions">
            <Link href={href(undefined, 1)} aria-current={!lang ? "page" : undefined}>Toutes</Link>
            {PREREG_LANGS.map((l) => (
              <Link key={l} href={href(l, 1)} aria-current={lang === l ? "page" : undefined}>
                {LANG_LABELS[l]}
              </Link>
            ))}
          </nav>
          <table>
            <caption className="sr-only">Préinscriptions Ascendrya</caption>
            <thead>
              <tr>
                <th scope="col">E-mail</th>
                <th scope="col">Langue</th>
                <th scope="col">Consentement</th>
              </tr>
            </thead>
            <tbody>
              {prereg.items.map((it, i) => (
                <tr key={`${page}-${i}`}>
                  <td>{clear ? it.email : maskEmail(it.email)}</td>
                  <td>{LANG_LABELS[(PREREG_LANGS as readonly string[]).includes(it.lang ?? "") ? (it.lang as PreregLang) : "unknown"]}</td>
                  <td>{fmtDate(it.consentAt)}{it.consentVersion ? ` (${it.consentVersion})` : ""}</td>
                </tr>
              ))}
              {prereg.items.length === 0 && (
                <tr><td colSpan={3}>Aucune préinscription.</td></tr>
              )}
            </tbody>
          </table>
          <p className="admin-actions">
            {page > 1 && <Link href={href(lang, page - 1)}>Page précédente</Link>}
            <span>Page {page} / {pages} ({prereg.matching} résultat{prereg.matching > 1 ? "s" : ""})</span>
            {page < pages && <Link href={href(lang, page + 1)}>Page suivante</Link>}
          </p>
        </>
      )}
    </section>
  );
}
