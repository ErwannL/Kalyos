import Link from "next/link";
import { localizePath } from "@/i18n/config";
import { getT } from "@/i18n/server";

export default async function NotFound() {
  const { lang, t } = await getT();
  return (
    <section className="section">
      <h1>{t.errors.notFoundTitle}</h1>
      <p className="prose">{t.errors.notFoundText}</p>
      <p>
        <Link className="btn" href={localizePath(lang, "/")}>
          {t.common.backHome}
        </Link>
      </p>
    </section>
  );
}
