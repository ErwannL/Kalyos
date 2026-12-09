import { headers } from "next/headers";
import type { Db } from "@/db/client";
import { adminT } from "@/i18n/admin";
import type { Lang } from "@/i18n/config";
import { getIngestKey } from "@/lib/crash/keys";
import { dataRouterUrlLine, originFromHeaders } from "@/lib/crash/url";
import { rotateIngestKeyAction } from "../../crashs/actions";

/** Clé d'ingestion des crashs et de la télémétrie : visible et modifiable par le seul rôle owner. */
export default async function CrashKey({ db, gameId, slug, lang }: { db: Db; gameId: string; slug: string; lang: Lang }) {
  const t = adminT(lang).games.crashKey;
  const [key, h] = await Promise.all([getIngestKey(db, gameId), headers()]);
  const line = key ? dataRouterUrlLine(originFromHeaders((n) => h.get(n)), slug, key) : null;
  return (
    <section aria-labelledby="crash-key-title">
      <h2 id="crash-key-title">{t.title}</h2>
      {key ? (
        <>
          <p>
            {t.key} <code data-testid="ingest-key">{key}</code>
          </p>
          <p>
            {t.paste} <code>Config/DefaultEngine.ini</code>, {t.section} <code>[CrashReportClient]</code> :
          </p>
          <pre>
            <code data-testid="data-router-url">{line}</code>
          </pre>
        </>
      ) : (
        <p>{t.none}</p>
      )}
      <form action={rotateIngestKeyAction}>
        <input type="hidden" name="gameId" value={gameId} />
        <button type="submit" className={key ? "danger" : undefined}>
          {key ? t.rotate : t.generate}
        </button>
      </form>
    </section>
  );
}
