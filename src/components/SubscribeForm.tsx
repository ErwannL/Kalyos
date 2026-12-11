"use client";

import Link from "next/link";
import { useActionState, useId, useState } from "react";
import { subscribeAction, type SubscribeState } from "@/app/abonnement/actions";
import { localizePath, type Lang } from "@/i18n/config";
import { getDictionary } from "@/i18n";

/**
 * Saisie en cours, par formulaire (clé : slug du jeu, "" pour la newsletter du studio), le temps de la visite.
 * L'accueil peut remonter ses formulaires sans que le visiteur n'y soit pour rien : passage de la version légère à la 3D
 * après la détection, puis retour à la version légère si le FPS chute (machine lente). Sans ce brouillon, l'adresse tapée
 * et la case cochée par le visiteur disparaissaient et « S'abonner » envoyait un formulaire vide ; de même, la confirmation
 * pouvait laisser place à un formulaire vide. Rien n'est écrit ailleurs qu'en mémoire de l'onglet ; le brouillon est
 * effacé dès que l'inscription est acceptée.
 */
const drafts = new Map<string, { email: string; consent: boolean }>();
const sent = new Set<string>();

/** Pour les tests : oublie les brouillons et les inscriptions envoyées. */
export function resetSubscribeDrafts() {
  drafts.clear();
  sent.clear();
}

/**
 * Formulaire RGPD réutilisable : e-mail + consentement explicite (case NON pré-cochée), rien d'autre.
 * `game` = slug d'un jeu « en-projet » (préinscription), absent = newsletter du studio.
 */
export default function SubscribeForm({ game, gameName, lang }: { game?: string; gameName?: string; lang: Lang }) {
  const key = game ?? "";
  const [state, action, pending] = useActionState<SubscribeState, FormData>(async (prev, formData) => {
    const next = await subscribeAction(prev, formData);
    if (next.status === "done") {
      drafts.delete(key);
      sent.add(key);
    }
    return next;
  }, sent.has(key) ? { status: "done" } : { status: "idle" });
  // La case reste non cochée tant que le visiteur ne l'a pas cochée lui-même pendant cette visite.
  const [email, setEmail] = useState(() => drafts.get(key)?.email ?? "");
  const [consent, setConsent] = useState(() => drafts.get(key)?.consent ?? false);
  const keep = (next: { email: string; consent: boolean }) => drafts.set(key, next);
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
      <input
        id={`${id}-email`}
        name="email"
        type="email"
        autoComplete="email"
        required
        maxLength={254}
        value={email}
        onChange={(e) => {
          setEmail(e.target.value);
          keep({ email: e.target.value, consent });
        }}
      />
      {/* Champ piège : invisible pour les humains, rempli par les robots. */}
      <div className="hp-field" aria-hidden="true">
        <label htmlFor={`${id}-website`}>{t.newsletter.honeypot}</label>
        <input id={`${id}-website`} name="website" type="text" tabIndex={-1} autoComplete="off" />
      </div>
      <div className="subscribe-check">
        <input
          id={`${id}-consent`}
          name="consent"
          type="checkbox"
          required
          checked={consent}
          onChange={(e) => {
            setConsent(e.target.checked);
            keep({ email, consent: e.target.checked });
          }}
        />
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
