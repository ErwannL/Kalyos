import Link from "next/link";
import { isFrOnlyPath, localizePath } from "@/i18n/config";
import { getRequestPath, getT } from "@/i18n/server";
import LanguageSwitcher from "./LanguageSwitcher";

export default async function SiteHeader() {
  const { lang, t } = await getT();
  const path = await getRequestPath();
  const l = (p: string) => localizePath(lang, p);
  return (
    <header className="site-header">
      <Link href={l("/")} className="brand">
        Kalyos
      </Link>
      <nav aria-label={t.common.mainNav}>
        <ul className="nav-list">
          <li>
            <Link href={l("/")}>{t.common.home}</Link>
          </li>
          <li>
            <Link href={l("/studio")}>{t.common.studio}</Link>
          </li>
          <li>
            <Link href={l("/jeux")}>{t.common.games}</Link>
          </li>
          <li>
            <Link href={l("/presse")}>{t.common.press}</Link>
          </li>
          <li>
            <Link href={l("/compte")}>{t.common.account}</Link>
          </li>
          {/* Admin : la langue est une préférence du compte staff, pas de sélecteur d'URL. */}
          {isFrOnlyPath(path) ? null : (
            <li>
              <LanguageSwitcher lang={lang} path={path} label={t.language.switcherLabel} names={t.language.names} />
            </li>
          )}
        </ul>
      </nav>
    </header>
  );
}
