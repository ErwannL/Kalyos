"use client";

import Link from "next/link";
import { useActionState, useId } from "react";
import { subscribeAction, type SubscribeState } from "@/app/abonnement/actions";
import { consentText } from "@/lib/subscriptions/consent";

/**
 * Formulaire RGPD réutilisable : e-mail + consentement explicite (case NON pré-cochée), rien d'autre.
 * `game` = slug d'un jeu « en-projet » (préinscription), absent = newsletter du studio.
 */
export default function SubscribeForm({ game, gameName }: { game?: string; gameName?: string }) {
  const [state, action, pending] = useActionState<SubscribeState, FormData>(subscribeAction, { status: "idle" });
  const id = useId();
  if (state.status === "done") {
    return (
      <p role="status" className="subscribe-done">
        Merci ! Si cette adresse peut être inscrite, un e-mail de confirmation vient de lui être envoyé. Cliquez sur le lien qu&apos;il
        contient pour valider votre inscription (valable 7 jours).
      </p>
    );
  }
  return (
    <form className="subscribe-form" action={action}>
      {game ? <input type="hidden" name="game" value={game} /> : null}
      <label htmlFor={`${id}-email`}>Adresse e-mail</label>
      <input id={`${id}-email`} name="email" type="email" autoComplete="email" required maxLength={254} />
      {/* Champ piège : invisible pour les humains, rempli par les robots. */}
      <div className="hp-field" aria-hidden="true">
        <label htmlFor={`${id}-website`}>Ne pas remplir</label>
        <input id={`${id}-website`} name="website" type="text" tabIndex={-1} autoComplete="off" />
      </div>
      <div className="subscribe-check">
        <input id={`${id}-consent`} name="consent" type="checkbox" required />
        <label htmlFor={`${id}-consent`}>
          {consentText(gameName)} <Link href="/confidentialite">Politique de confidentialité</Link>.
        </label>
      </div>
      {state.status === "error" ? (
        <p role="alert" className="subscribe-error">
          {state.message}
        </p>
      ) : null}
      <button type="submit" className="btn btn-primary" disabled={pending}>
        {pending ? "Envoi…" : game ? "Me préinscrire" : "M'inscrire à la newsletter"}
      </button>
    </form>
  );
}
