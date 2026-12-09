"use client";

import { useActionState, useId } from "react";
import type { Lang } from "@/i18n/config";
import { getDictionary } from "@/i18n";
import { accountSubscribeAction, type NewsletterState } from "./actions";

/** Abonnement depuis le compte : pas de champ e-mail (adresse du compte), case de consentement NON pré-cochée. */
export default function NewsletterSubscribeForm({ game, label, lang }: { game?: string; label: string; lang: Lang }) {
  const [state, action, pending] = useActionState<NewsletterState, FormData>(accountSubscribeAction, { status: "idle" });
  const id = useId();
  const t = getDictionary(lang);
  return (
    <form className="admin-form" action={action}>
      {game ? <input type="hidden" name="game" value={game} /> : null}
      <div className="subscribe-check">
        <input id={`${id}-consent`} name="consent" type="checkbox" required />
        <label htmlFor={`${id}-consent`}>{t.newsletter.consent(game ? label : undefined)}</label>
      </div>
      {state.status === "error" ? (
        <p role="alert" className="admin-error">
          {state.message}
        </p>
      ) : null}
      {state.status === "done" ? <p role="status">{t.newsletter.confirmationSent}</p> : null}
      <button type="submit" disabled={pending}>
        {pending ? t.common.sending : t.newsletter.subscribeTo(label)}
      </button>
    </form>
  );
}
