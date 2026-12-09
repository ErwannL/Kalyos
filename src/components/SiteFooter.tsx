import Link from "next/link";
import { localizePath } from "@/i18n/config";
import { getT } from "@/i18n/server";

export default async function SiteFooter() {
  const { lang, t } = await getT();
  const l = (p: string) => localizePath(lang, p);
  return (
    <footer className="site-footer">
      <p>{t.common.footerTagline}</p>
      <nav aria-label={t.common.footerNav}>
        <ul className="nav-list">
          <li>
            <Link href={l("/presse")}>{t.common.press}</Link>
          </li>
          <li>
            <Link href={l("/mentions-legales")}>{t.common.legalNotice}</Link>
          </li>
          <li>
            <Link href={l("/confidentialite")}>{t.common.privacy}</Link>
          </li>
        </ul>
      </nav>
    </footer>
  );
}
