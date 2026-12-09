"use client";

import Link from "next/link";
import { useActionState, useId } from "react";
import { subscribeAction, type SubscribeState } from "@/app/abonnement/actions";
import { localizePath, type Lang } from "@/i18n/config";
import { getDictionary } from "@/i18n";

/**
 * Formulaire RGPD réutilisable : e-mail + consentement explicite (case NON pré-cochée), rien d'autre.
 * `game` = slug d'un jeu « en-projet » (préinscription), absent = newsletter du studio.
 */
export default function SubscribeForm({ game, gameName, lang }: { game?: string; gameName?: string; lang: Lang }) {
  const [state, action, pending] = useActionState<SubscribeState, FormData>(subscribeAction, { status: "idle" });
  const id = useId();
  const t = getDictionary(lang);
  if (state.status === "done") {
    return (
      <p role="status" className="subscribe-done">
        {t.newsletter.done}
      </p>
    );
  }
  return (
    <form className="subscribe-form" action={action}>
      {game ? <input type="hidden" name="game" value={game} /> : null}
      <label htmlFor={`${id}-email`}>{t.newsletter.email}</label>
      <input id={`${id}-email`} name="email" type="email" autoComplete="email" required maxLength={254} />
      {/* Champ piège : invisible pour les humains, rempli par les robots. */}
      <div className="hp-field" aria-hidden="true">
        <label htmlFor={`${id}-website`}>{t.newsletter.honeypot}</label>
        <input id={`${id}-website`} name="website" type="text" tabIndex={-1} autoComplete="off" />
      </div>
      <div className="subscribe-check">
        <input id={`${id}-consent`} name="consent" type="checkbox" required />
        <label htmlFor={`${id}-consent`}>
          {t.newsletter.consent(gameName)} <Link href={localizePath(lang, "/confidentialite")}>{t.common.privacyPolicy}</Link>.
        </label>
      </div>
      {state.status === "error" ? (
        <p role="alert" className="subscribe-error">
          {state.message}
        </p>
      ) : null}
      <button type="submit" className="btn btn-primary" disabled={pending}>
        {pending ? t.newsletter.submitting : game ? t.newsletter.preRegister : t.newsletter.subscribe}
      </button>
    </form>
  );
}
