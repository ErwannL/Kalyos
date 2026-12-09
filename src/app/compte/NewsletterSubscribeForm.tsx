"use client";

import { useActionState, useId } from "react";
import { consentText } from "@/lib/subscriptions/consent";
import { accountSubscribeAction, type NewsletterState } from "./actions";

/** Abonnement depuis le compte : pas de champ e-mail (adresse du compte), case de consentement NON pré-cochée. */
export default function NewsletterSubscribeForm({ game, label }: { game?: string; label: string }) {
  const [state, action, pending] = useActionState<NewsletterState, FormData>(accountSubscribeAction, { status: "idle" });
  const id = useId();
  return (
    <form className="admin-form" action={action}>
      {game ? <input type="hidden" name="game" value={game} /> : null}
      <div className="subscribe-check">
        <input id={`${id}-consent`} name="consent" type="checkbox" required />
        <label htmlFor={`${id}-consent`}>{consentText(game ? label : undefined)}</label>
      </div>
      {state.status === "error" ? (
        <p role="alert" className="admin-error">
          {state.message}
        </p>
      ) : null}
      {state.status === "done" ? <p role="status">Un e-mail de confirmation vient d&apos;être envoyé à l&apos;adresse de votre compte.</p> : null}
      <button type="submit" disabled={pending}>
        {pending ? "Envoi…" : `S'abonner : ${label}`}
      </button>
    </form>
  );
}
