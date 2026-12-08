import { headers } from "next/headers";
import type { Db } from "@/db/client";
import { getIngestKey } from "@/lib/crash/keys";
import { dataRouterUrlLine, originFromHeaders } from "@/lib/crash/url";
import { rotateIngestKeyAction } from "../../crashs/actions";

/** Clé d'ingestion des crashs et de la télémétrie : visible et modifiable par le seul rôle owner. */
export default async function CrashKey({ db, gameId, slug }: { db: Db; gameId: string; slug: string }) {
  const [key, h] = await Promise.all([getIngestKey(db, gameId), headers()]);
  const line = key ? dataRouterUrlLine(originFromHeaders((n) => h.get(n)), slug, key) : null;
  return (
    <section aria-labelledby="crash-key-title">
      <h2 id="crash-key-title">Crash reports et télémétrie</h2>
      {key ? (
        <>
          <p>
            Clé d&apos;ingestion : <code data-testid="ingest-key">{key}</code>
          </p>
          <p>À coller dans <code>Config/DefaultEngine.ini</code>, section <code>[CrashReportClient]</code> :</p>
          <pre>
            <code data-testid="data-router-url">{line}</code>
          </pre>
        </>
      ) : (
        <p>Aucune clé : les crashs et la télémétrie du jeu sont refusés (401) tant qu&apos;elle n&apos;est pas générée.</p>
      )}
      <form action={rotateIngestKeyAction}>
        <input type="hidden" name="gameId" value={gameId} />
        <button type="submit" className={key ? "danger" : undefined}>
          {key ? "Faire tourner la clé (révoque l'ancienne)" : "Générer la clé"}
        </button>
      </form>
    </section>
  );
}
