import Link from "next/link";
import { isFrOnlyPath, localizePath } from "@/i18n/config";
import { getRequestPath, getT } from "@/i18n/server";
import LanguageSwitcher from "./LanguageSwitcher";
import HelpMenu from "./onboarding/HelpMenu";

export default async function SiteHeader() {
  const { lang, t } = await getT();
  const path = await getRequestPath();
  const l = (p: string) => localizePath(lang, p);
  // État actif (vert phosphore) : page courante, y compris ses sous-pages.
  const cur = (p: string) => (p === "/" ? path === "/" : path === p || path.startsWith(`${p}/`)) ? ("page" as const) : undefined;
  return (
    <header className="site-header">
      <Link href={l("/")} className="brand">
        Kalyos
      </Link>
      <nav aria-label={t.common.mainNav}>
        <ul className="nav-list">
          <li>
            <Link href={l("/")} aria-current={cur("/")}>{t.common.home}</Link>
          </li>
          <li>
            <Link href={l("/jeux")} aria-current={cur("/jeux")}>{t.common.games}</Link>
          </li>
          <li>
            <Link href={l("/studio")} aria-current={cur("/studio")}>{t.common.studio}</Link>
          </li>
          <li>
            <Link href={l("/presse")} aria-current={cur("/presse")}>{t.common.press}</Link>
          </li>
          <li>
            <Link href={l("/compte")} aria-current={cur("/compte")} data-tour="nav-account">{t.common.account}</Link>
          </li>
          {/* Menu « Aide » : visite guidée, « Quoi de neuf », visite admin (chapitre 3). */}
          <li>
            <HelpMenu lang={lang} />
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
