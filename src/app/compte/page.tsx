import type { Metadata } from "next";
import { getDb } from "@/db/client";
import { requirePlayer } from "@/lib/players/guards";
import { listLinkedGames } from "@/lib/players/tokens";
import { listAvailableLists, listPlayerSubscriptions } from "@/lib/subscriptions/account";
import { accountUnsubscribeAction, logoutAction } from "./actions";
import NewsletterSubscribeForm from "./NewsletterSubscribeForm";
import DeleteAccountForm from "./DeleteAccountForm";

export const metadata: Metadata = { title: "Mon compte", robots: { index: false, follow: false } };

const dateFr = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "Europe/Paris" });

export default async function ComptePage() {
  const player = await requirePlayer();
  const linked = await listLinkedGames(getDb(), player.id);
  const subs = await listPlayerSubscriptions(getDb(), player.id);
  const available = await listAvailableLists(getDb(), player.id);
  return (
    <section className="admin-card">
      <h1>Mon compte</h1>
      <h2>Profil</h2>
      <dl>
        <dt>Pseudo</dt>
        <dd>{player.displayName}</dd>
        <dt>Adresse e-mail</dt>
        <dd>{player.email}</dd>
        <dt>Compte créé le</dt>
        <dd>{dateFr.format(player.createdAt)}</dd>
      </dl>

      <h2>Jeux liés</h2>
      {linked.length === 0 ? (
        <p>Aucun jeu lié pour l&apos;instant. Connectez-vous depuis un jeu Kalyos avec ces identifiants.</p>
      ) : (
        <ul>
          {linked.map((g) => (
            <li key={g.slug}>
              {g.name} (lié le {dateFr.format(g.linkedAt)})
            </li>
          ))}
        </ul>
      )}

      <h2>Newsletter et préinscriptions</h2>
      <p>
        Abonnements faits depuis ce compte. Pour s&apos;abonner, une confirmation par e-mail est demandée à l&apos;adresse du
        compte. Un abonnement fait ailleurs (formulaire du site) se gère avec le lien de désinscription de ses e-mails.
      </p>
      {subs.length === 0 ? (
        <p>Aucun abonnement pour l&apos;instant.</p>
      ) : (
        <ul aria-label="Mes abonnements">
          {subs.map((s) => (
            <li key={s.id}>
              {s.label} : {s.confirmedAt ? `confirmé (consentement du ${dateFr.format(s.consentAt)})` : "en attente de confirmation par e-mail"}
              <form action={accountUnsubscribeAction}>
                <input type="hidden" name="id" value={s.id} />
                <button type="submit" className="secondary">
                  Me désabonner : {s.label}
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}
      {available.map((l) => (
        <NewsletterSubscribeForm key={l.game ?? "newsletter"} game={l.game} label={l.label} />
      ))}

      <h2>Mes données</h2>
      <p>
        Vous pouvez télécharger toutes les données que Kalyos détient sur vous.{" "}
        {/* Lien direct (pas next/link) : réponse en téléchargement, pas une page. */}
        <a href="/compte/export" download>
          Exporter mes données (JSON)
        </a>
      </p>

      <form action={logoutAction}>
        <button type="submit" className="secondary">
          Se déconnecter
        </button>
      </form>

      <h2>Supprimer mon compte</h2>
      <p>
        Cette action est irréversible : votre profil, vos sessions, vos jetons de jeu et vos abonnements newsletter sont supprimés immédiatement.
      </p>
      <DeleteAccountForm />
    </section>
  );
}
