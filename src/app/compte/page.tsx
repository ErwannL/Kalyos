import type { Metadata } from "next";
import { getDb } from "@/db/client";
import { dateFormatter } from "@/i18n";
import { getT } from "@/i18n/server";
import { requirePlayer } from "@/lib/players/guards";
import { listLinkedGames } from "@/lib/players/tokens";
import {
  DELETED_GAME_LABEL,
  listAvailableLists,
  listPlayerSubscriptions,
} from "@/lib/subscriptions/account";
import { accountUnsubscribeAction, logoutAction } from "./actions";
import NewsletterSubscribeForm from "./NewsletterSubscribeForm";
import DeleteAccountForm from "./DeleteAccountForm";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t.account.title, robots: { index: false, follow: false } };
}

export default async function ComptePage() {
  const player = await requirePlayer();
  const { lang, t } = await getT();
  const dateFmt = dateFormatter(lang, "Europe/Paris");
  const linked = await listLinkedGames(getDb(), player.id);
  const subs = await listPlayerSubscriptions(getDb(), player.id);
  const available = await listAvailableLists(getDb(), player.id);
  const a = t.account;
  const subLabel = (s: { gameId: string | null; label: string }) =>
    s.gameId === null ? t.newsletter.studioList : s.label === DELETED_GAME_LABEL ? t.newsletter.deletedGame : s.label;
  return (
    <section className="admin-card">
      <h1>{a.title}</h1>
      <h2 data-tour="account-profile">{a.profile}</h2>
      <dl>
        <dt>{a.nickname}</dt>
        <dd>{player.username ?? player.displayName}</dd>
        <dt>{a.email}</dt>
        <dd>{player.email ?? a.noEmail}</dd>
        <dt>{a.createdOn}</dt>
        <dd>{dateFmt.format(player.createdAt)}</dd>
      </dl>

      <h2 data-tour="account-games">{a.linkedGames}</h2>
      {linked.length === 0 ? (
        <p>{a.noLinkedGames}</p>
      ) : (
        <ul>
          {linked.map((g) => (
            <li key={g.slug}>{a.linkedOn(g.name, dateFmt.format(g.linkedAt))}</li>
          ))}
        </ul>
      )}

      <h2 data-tour="account-subscriptions">{a.subsTitle}</h2>
      <p>{a.subsIntro}</p>
      {subs.length === 0 ? (
        <p>{a.noSubs}</p>
      ) : (
        <ul aria-label={a.mySubs}>
          {subs.map((s) => (
            <li key={s.id}>
              {subLabel(s)} : {s.confirmedAt ? a.subConfirmed(dateFmt.format(s.consentAt)) : a.subPending}
              <form action={accountUnsubscribeAction}>
                <input type="hidden" name="id" value={s.id} />
                <button type="submit" className="secondary">
                  {a.unsubscribe(subLabel(s))}
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}
      {!player.email && <p>{a.subsNeedEmail}</p>}
      {player.email &&
        available.map((l) => (
          <NewsletterSubscribeForm
            key={l.game ?? "newsletter"}
            game={l.game}
            label={l.game === undefined ? t.newsletter.studioList : l.label}
            lang={lang}
          />
        ))}

      <h2 data-tour="account-data">{a.myData}</h2>
      <p>
        {a.myDataIntro}{" "}
        {/* Lien direct (pas next/link) : réponse en téléchargement, pas une page. */}
        <a href="/compte/export" download>
          {a.exportData}
        </a>
      </p>

      <form action={logoutAction}>
        <button type="submit" className="secondary">
          {a.logOut}
        </button>
      </form>

      <h2>{a.deleteTitle}</h2>
      <p>{a.deleteIntro}</p>
      <DeleteAccountForm lang={lang} />
    </section>
  );
}
