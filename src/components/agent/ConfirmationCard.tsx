"use client";

import { useEffect, useState } from "react";
import type { ConfirmationCard as ConfirmationCardData } from "@/lib/agents/core/protocol";
import type { AgentDictionary } from "@/i18n/agent-fr";
import type { CardEntry } from "./chat-state";

/** Plus long délai d'un `setTimeout` (au-delà, il se déclenche aussitôt). */
const MAX_TIMEOUT_MS = 2_147_000_000;

/** Carte de confirmation d'une action préparée par l'agent : rien ne part sans clic humain. */
export default function ConfirmationCard({
  card,
  entry,
  texts,
  timeLocale,
  onDecide,
}: {
  card: ConfirmationCardData;
  entry: CardEntry;
  texts: AgentDictionary["card"];
  /** Locale Intl pour l'heure d'expiration. */
  timeLocale: string;
  onDecide: (decision: "confirm" | "cancel") => void;
}) {
  const expiry = Date.parse(card.expiresAt);
  const [expired, setExpired] = useState(() => Number.isFinite(expiry) && expiry <= Date.now());
  useEffect(() => {
    if (!Number.isFinite(expiry) || expired) return;
    const timer = setTimeout(() => setExpired(true), Math.min(Math.max(expiry - Date.now(), 0), MAX_TIMEOUT_MS));
    return () => clearTimeout(timer);
  }, [expiry, expired]);

  const status = entry.decision?.status ?? (expired ? "expired" : "pending");
  const decided = entry.decision !== null || expired;
  const disabled = decided || entry.busy;
  const time = Number.isFinite(expiry)
    ? new Intl.DateTimeFormat(timeLocale, { hour: "2-digit", minute: "2-digit" }).format(new Date(expiry))
    : null;

  return (
    <section className="agent-card" aria-label={card.title} data-status={status}>
      <h3 className="agent-card-title">{card.title}</h3>
      <ul className="agent-card-lines">
        {card.lines.map((line, i) => (
          <li key={i}>{line}</li>
        ))}
      </ul>
      {time && !decided ? <p className="agent-card-meta">{texts.expiresAt(time)}</p> : null}
      <div className="agent-card-actions">
        <button type="button" className="agent-btn agent-btn-primary" disabled={disabled} onClick={() => onDecide("confirm")}>
          {texts.confirm}
        </button>
        <button type="button" className="agent-btn" disabled={disabled} onClick={() => onDecide("cancel")}>
          {texts.cancel}
        </button>
      </div>
      <p className="agent-card-status" role="status">
        {entry.busy ? texts.working : decided ? texts.status[status] : null}
        {entry.decision?.message ? ` ${entry.decision.message}` : null}
      </p>
    </section>
  );
}
