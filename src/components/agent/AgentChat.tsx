"use client";

import { usePathname } from "next/navigation";
import {
  useCallback,
  useEffect,
  useId,
  useReducer,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import "./agent.css";
import type { AgentDictionary } from "@/i18n/agent-fr";
import { INTL_LOCALE, localizePath, splitLang, type Lang } from "@/i18n/config";
import {
  MAX_MESSAGE_LENGTH,
  TOUR_EVENT,
  isConfirmationCard,
  type ActionDecisionResponse,
  type AgentCard,
  type AgentErrorCode,
  type ChatRequest,
  type ClientAction,
  type ConversationResponse,
  type PendingActionStatus,
  type Source,
  type TourEventDetail,
} from "@/lib/agents/core/protocol";
import AgentMarkdown from "./AgentMarkdown";
import ConfirmationCard from "./ConfirmationCard";
import { chatReducer, hasConversation, initialChatState, isBusy, shouldResync, toPlainText, type AssistantMessage, type ChatErrorCode } from "./chat-state";
import { scrollLogOnKey } from "./log-keys";
import { isAllowedLink, isInternalPath, localizeInternalHref } from "./links";
import { readSse } from "./sse";

export interface AgentChatProps {
  /** Racine des routes de l'agent, par exemple `/api/agent/user`. */
  endpoint: string;
  lang: Lang;
  /** Dictionnaire `agent.*`. */
  texts: AgentDictionary;
  /** Questions proposées quand la conversation est vide (3 au plus). */
  suggestions?: string[];
  /** Rendu d'une carte d'un type inconnu du socle (ex. `chart`) ; `null` ou absent : rien n'est affiché. */
  renderCard?: (card: AgentCard) => ReactNode | null;
  /** Texte à mettre dans le champ SANS l'envoyer ; un nouveau `nonce` réapplique le même texte. */
  prefill?: { text: string; nonce: number };
  /** Appelée pour chaque action cliente demandée par l'agent ; renvoyer `true` indique qu'elle est prise en charge. */
  onClientAction?: (action: ClientAction) => boolean | void;
  /** Le panneau est visible (le widget le garde monté, masqué, après la première ouverture). Absent : toujours visible. */
  open?: boolean;
  /** Place le focus dans le champ au montage. */
  autoFocus?: boolean;
  /** Masque le titre interne (le conteneur, par exemple le dialogue du widget, porte déjà le sien). */
  hideTitle?: boolean;
  /** Identifiant de l'élément titre interne (pour `aria-labelledby` d'un conteneur). */
  titleId?: string;
}

const JSON_HEADERS = { "Content-Type": "application/json", Accept: "application/json" };
const COUNTER_FROM = Math.floor(MAX_MESSAGE_LENGTH * 0.8);
const STATUSES: readonly PendingActionStatus[] = ["pending", "confirmed", "cancelled", "failed", "expired"];

/** Délai maximal des requêtes courtes (historique, avis, décision, suppression), jamais du flux de chat. */
const REQUEST_TIMEOUT_MS = 15_000;

/**
 * Signal qui s'interrompt après `ms` ou dès que `parent` s'interrompt. Fait à la main : `AbortSignal.any` n'existe
 * que depuis Chrome 116, Firefox 124 et Safari 17.4, au-delà des 5 dernières années visées. `dispose` nettoie le minuteur.
 */
function timeoutSignal(ms: number, parent?: AbortSignal): { signal: AbortSignal; dispose: () => void } {
  const controller = new AbortController();
  const onParentAbort = () => controller.abort();
  if (parent?.aborted) controller.abort();
  else parent?.addEventListener("abort", onParentAbort, { once: true });
  const timer = setTimeout(() => controller.abort(), ms);
  return {
    signal: controller.signal,
    dispose: () => {
      clearTimeout(timer);
      parent?.removeEventListener("abort", onParentAbort);
    },
  };
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/** Lit le corps d'erreur `{ error: { code, message?, retryAfter? } }` d'une réponse non-flux. */
async function readErrorResponse(res: Response): Promise<{ code: ChatErrorCode; retryAfter?: number }> {
  const codes: readonly AgentErrorCode[] = ["invalid", "unauthorized", "rate_limited", "quota_daily", "not_configured", "model_error"];
  try {
    const body: unknown = await res.json();
    const error = isRecord(body) ? body.error : null;
    if (isRecord(error) && typeof error.code === "string" && (codes as readonly string[]).includes(error.code)) {
      const retryAfter = typeof error.retryAfter === "number" ? error.retryAfter : undefined;
      return { code: error.code as AgentErrorCode, retryAfter };
    }
  } catch {
    // corps absent ou illisible : repli ci-dessous
  }
  const header = Number(res.headers.get("retry-after"));
  if (res.status === 429) return { code: "rate_limited", retryAfter: Number.isFinite(header) && header > 0 ? header : undefined };
  if (res.status === 401 || res.status === 403) return { code: "unauthorized" };
  if (res.status >= 500) return { code: "model_error" };
  return { code: "invalid" };
}

export default function AgentChat({
  endpoint,
  lang,
  texts,
  suggestions,
  renderCard,
  prefill,
  onClientAction,
  open = true,
  autoFocus,
  hideTitle,
  titleId,
}: AgentChatProps) {
  const [state, dispatch] = useReducer(chatReducer, initialChatState);
  const [input, setInput] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const [deleting, setDeleting] = useState(false);

  const pathname = usePathname();
  const ids = useId();
  const inputId = `${ids}-input`;
  const hintId = `${ids}-hint`;
  const counterId = `${ids}-counter`;
  const ownTitleId = titleId ?? `${ids}-title`;

  const abortRef = useRef<AbortController | null>(null);
  const idCounter = useRef(0);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLOListElement>(null);
  // Vrai entre l'envoi d'une question et son placement en haut de la zone visible.
  const anchorPendingRef = useRef(false);
  const shownFirstIdRef = useRef<string | null>(null);
  const keepBtnRef = useRef<HTMLButtonElement>(null);
  // Suppression en attente : aucune question ne part (resetConversation l'effacerait à la fin).
  const deletingRef = useRef(false);
  // Valeurs lues dans des fonctions asynchrones sans les rendre dépendantes de chaque rendu.
  const latest = useRef({ chat: state, path: "/", onClientAction, lang, endpoint });
  const currentPath = splitLang(pathname ?? "/").path;
  useEffect(() => {
    latest.current = { chat: state, path: currentPath, onClientAction, lang, endpoint };
  });

  const busy = isBusy(state);

  // ---- Historique au montage ----
  useEffect(() => {
    const controller = new AbortController();
    const { signal, dispose } = timeoutSignal(REQUEST_TIMEOUT_MS, controller.signal);
    dispatch({ type: "history-loading" });
    (async () => {
      try {
        const res = await fetch(`${endpoint}/conversation`, { headers: { Accept: "application/json" }, signal });
        if (!res.ok) throw new Error("history");
        const data = (await res.json()) as ConversationResponse;
        const conversation = data.conversation && Array.isArray(data.conversation.messages) ? data.conversation : null;
        dispatch({ type: "history-loaded", conversation, retentionDays: Number(data.retentionDays) });
      } catch {
        if (!controller.signal.aborted) dispatch({ type: "history-failed" });
      } finally {
        dispose();
      }
    })();
    return () => {
      controller.abort();
      abortRef.current?.abort();
    };
  }, [endpoint]);

  // ---- Relecture de l'historique : le serveur est la source de vérité ----
  // Le layout racine n'est pas rendu de nouveau lors d'une navigation côté client : après une déconnexion, une connexion ou un
  // changement de compte, le panneau garderait la conversation de la personne précédente. À chaque ouverture et à chaque
  // changement de chemin, si rien n'est en cours et si le panneau contient une conversation, on redemande la conversation du
  // principal courant ; si ce n'est pas celle affichée, l'état est remplacé (vide s'il n'y en a pas). « Nouvelle conversation »
  // vide le panneau : rien à relire, donc rien n'est ramené. Si la relecture échoue, l'affichage reste tel quel.
  const previousView = useRef({ open, pathname });
  const resyncRef = useRef<AbortController | null>(null);
  useEffect(() => {
    const before = previousView.current;
    previousView.current = { open, pathname };
    const reopened = open && !before.open;
    if (!reopened && before.pathname === pathname) return;
    const { chat } = latest.current;
    if (chat.status !== "idle" || abortRef.current || deletingRef.current || !hasConversation(chat)) return;
    resyncRef.current?.abort();
    const controller = new AbortController();
    resyncRef.current = controller;
    const { signal, dispose } = timeoutSignal(REQUEST_TIMEOUT_MS, controller.signal);
    (async () => {
      try {
        const res = await fetch(`${latest.current.endpoint}/conversation`, { headers: { Accept: "application/json" }, signal, cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as ConversationResponse;
        if (controller.signal.aborted) return;
        const conversation = data.conversation && Array.isArray(data.conversation.messages) ? data.conversation : null;
        // Même règle que le réducteur, évaluée sur l'état le plus récent : le brouillon et les messages d'état de la personne
        // précédente partent avec sa conversation.
        if (shouldResync(latest.current.chat, conversation?.id ?? null) && !abortRef.current && !deletingRef.current) {
          setInput("");
          setNotice(null);
          setConfirmingDelete(false);
          // L'annonce vocale porte la dernière réponse de la personne précédente : elle part aussi, même si la conversation
          // relue n'est pas vide.
          setAnnouncement("");
        }
        dispatch({ type: "history-resync", conversation, retentionDays: Number(data.retentionDays) });
      } catch {
        // échec réseau ou délai dépassé : on garde l'affichage
      } finally {
        dispose();
      }
    })();
  }, [open, pathname]);
  useEffect(() => () => resyncRef.current?.abort(), []);

  // ---- Focus et préremplissage ----
  useEffect(() => {
    if (autoFocus) textareaRef.current?.focus();
  }, [autoFocus]);
  // Préremplissage : appliqué au rendu quand le `nonce` change (jamais envoyé), puis focus dans le champ.
  const prefillNonce = prefill?.nonce;
  const [appliedNonce, setAppliedNonce] = useState<number | undefined>(undefined);
  if (prefill && prefill.nonce !== appliedNonce) {
    setAppliedNonce(prefill.nonce);
    setInput(prefill.text.slice(0, MAX_MESSAGE_LENGTH));
  }
  useEffect(() => {
    if (prefillNonce !== undefined) textareaRef.current?.focus();
  }, [prefillNonce]);

  // ---- Défilement ----
  // Historique chargé : la zone s'ouvre sur la fin. Question envoyée : elle se place en haut de la zone visible, puis on ne défile
  // plus de nous-mêmes : le début de la réponse reste visible pendant qu'elle arrive, et la personne défile comme elle veut.
  // Pour que la question puisse monter tout en haut alors que la réponse est encore courte, la liste reçoit en bas la hauteur
  // qui manque (elle diminue à mesure que la réponse grandit, et disparaît quand elle remplit la zone).
  useEffect(() => {
    const log = logRef.current;
    const list = listRef.current;
    const firstId = state.messages[0]?.id ?? null;
    if (!log || !list) {
      shownFirstIdRef.current = firstId;
      return;
    }
    const lastUser = [...state.messages].reverse().find((m) => m.role === "user");
    const sentHere = lastUser !== undefined && lastUser.id.startsWith("local-user-");
    if (!sentHere) {
      list.style.paddingBottom = "";
      if (shownFirstIdRef.current !== firstId) log.scrollTop = log.scrollHeight;
      shownFirstIdRef.current = firstId;
      return;
    }
    shownFirstIdRef.current = firstId;
    const userEls = list.querySelectorAll<HTMLElement>(".agent-msg-user");
    const userEl = userEls[userEls.length - 1];
    const lastEl = list.lastElementChild;
    if (!userEl || !lastEl) return;
    const style = getComputedStyle(log);
    const padTop = parseFloat(style.paddingTop) || 0;
    const padBottom = parseFloat(style.paddingBottom) || 0;
    const userTop = userEl.getBoundingClientRect().top;
    const turnHeight = lastEl.getBoundingClientRect().bottom - userTop;
    list.style.paddingBottom = `${Math.ceil(Math.max(0, log.clientHeight - padTop - padBottom - turnHeight))}px`;
    if (anchorPendingRef.current) {
      anchorPendingRef.current = false;
      log.scrollTop += userTop - log.getBoundingClientRect().top - padTop;
    }
  }, [state.messages]);

  // La dernière réponse annoncée ne survit pas à une conversation vidée ou relue du serveur (ajustement pendant le rendu).
  if (state.messages.length === 0 && announcement !== "") setAnnouncement("");

  // ---- Annonce vocale : « écrit… » au début, réponse complète une seule fois à la fin ----
  const streamingNow = state.messages.some((m) => m.role === "assistant" && m.streaming);
  const wasStreaming = useRef(false);
  const lastMessage = state.messages[state.messages.length - 1];
  useEffect(() => {
    if (streamingNow && !wasStreaming.current) setAnnouncement(texts.status.writing);
    if (!streamingNow && wasStreaming.current) {
      setAnnouncement(lastMessage && lastMessage.role === "assistant" ? toPlainText(lastMessage.content) : "");
    }
    wasStreaming.current = streamingNow;
  }, [streamingNow, lastMessage, texts.status.writing]);

  // ---- Actions client ----
  const handleClientAction = useCallback((action: ClientAction) => {
    if (latest.current.onClientAction?.(action) === true) return;
    if (action.type === "start_tour") {
      const event = new CustomEvent<TourEventDetail>(TOUR_EVENT, { cancelable: true, detail: { action: "start", tour: action.tour } });
      // La visite appelle preventDefault() quand elle prend l'événement en charge ; sinon `dispatchEvent` renvoie true.
      if (window.dispatchEvent(event)) dispatch({ type: "tour-unavailable" });
    }
  }, []);

  // ---- Envoi ----
  const send = useCallback(
    async (raw: string) => {
      const text = raw.trim();
      if (!text || text.length > MAX_MESSAGE_LENGTH || abortRef.current || deletingRef.current) return;
      const controller = new AbortController();
      abortRef.current = controller;
      const n = ++idCounter.current;
      anchorPendingRef.current = true;
      setNotice(null);
      setConfirmingDelete(false);
      setInput("");
      dispatch({ type: "send", userId: `local-user-${n}`, assistantId: `local-assistant-${n}`, text });
      const { chat: { conversationId }, path, lang: requestLang, endpoint: url } = latest.current;
      const body: ChatRequest = { message: text, lang: requestLang, path, ...(conversationId ? { conversationId } : {}) };
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
          body: JSON.stringify(body),
          signal: controller.signal,
        });
        const isStream = (res.headers.get("content-type") ?? "").includes("text/event-stream");
        if (!res.ok || !isStream || !res.body) {
          const error = await readErrorResponse(res);
          if (!controller.signal.aborted) dispatch({ type: "request-error", error });
          return;
        }
        for await (const event of readSse(res.body)) {
          if (controller.signal.aborted) break;
          dispatch({ type: "event", event });
          if (event.type === "action") handleClientAction(event.action);
          // `done` ou `error` : le tour est terminé même si le serveur laisse le flux ouvert (readSse annule le flux en sortant).
          if (event.type === "done" || event.type === "error") break;
        }
        if (!controller.signal.aborted) dispatch({ type: "stream-ended" });
      } catch {
        if (!controller.signal.aborted) dispatch({ type: "request-error", error: { code: "network" } });
      } finally {
        if (abortRef.current === controller) abortRef.current = null;
      }
    },
    [handleClientAction],
  );

  const stop = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    dispatch({ type: "stop" });
  }, []);

  const resetConversation = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    dispatch({ type: "reset" });
    setInput("");
    setNotice(null);
    setConfirmingDelete(false);
    textareaRef.current?.focus();
  }, []);

  const deleteConversation = useCallback(async () => {
    if (deletingRef.current) return;
    const id = latest.current.chat.conversationId;
    if (id) {
      deletingRef.current = true;
      setDeleting(true);
      // La réponse en cours est interrompue AVANT le DELETE : sinon le serveur pourrait écrire la fin après la suppression.
      if (abortRef.current) {
        abortRef.current.abort();
        abortRef.current = null;
        dispatch({ type: "stop" });
      }
      const { signal, dispose } = timeoutSignal(REQUEST_TIMEOUT_MS);
      try {
        const res = await fetch(`${latest.current.endpoint}/conversation?id=${encodeURIComponent(id)}`, { method: "DELETE", signal });
        if (!res.ok) throw new Error("delete");
      } catch {
        setNotice(texts.panel.deleteFailed);
        setConfirmingDelete(false);
        return;
      } finally {
        dispose();
        deletingRef.current = false;
        setDeleting(false);
      }
    }
    resetConversation();
  }, [resetConversation, texts.panel.deleteFailed]);

  // Le focus va sur le choix sûr (« Garder ») quand la confirmation en ligne apparaît.
  useEffect(() => {
    if (confirmingDelete) keepBtnRef.current?.focus();
  }, [confirmingDelete]);

  // ---- Avis ----
  const sendFeedback = useCallback(
    async (message: AssistantMessage, value: 1 | -1) => {
      const previous = message.feedback;
      dispatch({ type: "feedback", messageId: message.id, value });
      const { signal, dispose } = timeoutSignal(REQUEST_TIMEOUT_MS);
      try {
        const res = await fetch(`${latest.current.endpoint}/feedback`, {
          method: "POST",
          headers: JSON_HEADERS,
          body: JSON.stringify({ messageId: message.id, value }),
          signal,
        });
        if (!res.ok) throw new Error("feedback");
      } catch {
        // Retour arrière seulement si l'avis affiché est encore celui de cette requête (pas un choix plus récent).
        const shown = latest.current.chat.messages.find((m) => m.role === "assistant" && m.id === message.id);
        if (shown && shown.role === "assistant" && shown.feedback === value) {
          dispatch({ type: "feedback", messageId: message.id, value: previous });
        }
        setNotice(texts.feedback.failed);
      } finally {
        dispose();
      }
    },
    [texts.feedback.failed],
  );

  // ---- Cartes de confirmation ----
  const decide = useCallback(
    async (messageId: string, actionId: string, decision: "confirm" | "cancel") => {
      dispatch({ type: "card-busy", messageId, actionId, busy: true });
      const { signal, dispose } = timeoutSignal(REQUEST_TIMEOUT_MS);
      try {
        const res = await fetch(`${latest.current.endpoint}/actions/${encodeURIComponent(actionId)}`, {
          method: "POST",
          headers: JSON_HEADERS,
          body: JSON.stringify({ decision }),
          signal,
        });
        const data: unknown = await res.json().catch(() => null);
        const status = isRecord(data) ? data.status : null;
        if (typeof status === "string" && (STATUSES as readonly string[]).includes(status)) {
          const message = (data as ActionDecisionResponse).message;
          dispatch({ type: "card-decided", messageId, actionId, status: status as PendingActionStatus, message });
          return;
        }
        throw new Error("decision");
      } catch {
        dispatch({ type: "card-busy", messageId, actionId, busy: false });
        setNotice(texts.errors.network);
      } finally {
        dispose();
      }
    },
    [texts.errors.network],
  );

  // ---- Saisie ----
  const tooLong = input.length > MAX_MESSAGE_LENGTH;
  const canSend = input.trim().length > 0 && !tooLong && !busy && !deleting && state.status !== "loading-history";
  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    if (canSend) void send(input);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  };

  const errorText = (code: ChatErrorCode, retryAfter?: number): string => {
    switch (code) {
      case "invalid":
        return texts.errors.invalid;
      case "unauthorized":
        return texts.errors.unauthorized;
      case "rate_limited":
        return texts.errors.rateLimited(retryAfter !== undefined ? Math.ceil(retryAfter) : null);
      case "quota_daily":
        return texts.errors.quotaDaily;
      case "not_configured":
        return texts.errors.notConfigured;
      case "model_error":
        return texts.errors.modelError;
      case "network":
        return texts.errors.network;
    }
  };

  const formatDate = (iso: string): string | null => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? null : new Intl.DateTimeFormat(INTL_LOCALE[lang], { dateStyle: "long" }).format(d);
  };

  const renderSources = (sources: Source[]) => (
    <div className="agent-sources">
      <p className="agent-sources-title">{texts.sources.title}</p>
      <ul>
        {sources.map((s, i) => {
          const date = s.updatedAt ? formatDate(s.updatedAt) : null;
          const linkable = isAllowedLink(s.url, [s]) && s.url !== null;
          return (
            <li key={`${s.title}-${i}`}>
              {linkable && s.url !== null ? (
                isInternalPath(s.url) ? (
                  <a href={localizeInternalHref(lang, s.url)}>{s.title}</a>
                ) : (
                  <a href={s.url} target="_blank" rel="noopener noreferrer">
                    {s.title}
                  </a>
                )
              ) : (
                <span>{s.title}</span>
              )}
              {s.ref && !s.title.includes(s.ref) ? <span className="agent-source-meta"> · {s.ref}</span> : null}
              {date ? <span className="agent-source-meta"> · {texts.sources.updatedOn(date)}</span> : null}
            </li>
          );
        })}
      </ul>
    </div>
  );

  const renderAssistant = (m: AssistantMessage) => {
    const showFeedback = m.persisted && !m.streaming && m.content !== "" && !m.error;
    const empty = !m.streaming && !m.content && !m.error && !m.stopped && m.cards.length === 0;
    return (
      <li key={m.id} className="agent-msg agent-msg-assistant" data-streaming={m.streaming || undefined}>
        <p className="agent-msg-role">{texts.messages.assistant}</p>
        {m.content ? (
          <AgentMarkdown lang={lang} sources={m.sources}>
            {m.content}
          </AgentMarkdown>
        ) : null}
        {m.streaming ? (
          <p className="agent-progress" aria-hidden="true">
            {m.tool ? texts.status.searching : texts.status.writing}
          </p>
        ) : null}
        {m.cards.map((entry, i) => {
          if (isConfirmationCard(entry.card)) {
            const card = entry.card;
            return (
              <ConfirmationCard
                key={`${card.actionId}-${i}`}
                card={card}
                entry={entry}
                texts={texts.card}
                timeLocale={INTL_LOCALE[lang]}
                onDecide={(decision) => void decide(m.id, card.actionId, decision)}
              />
            );
          }
          const custom = renderCard?.(entry.card) ?? null;
          return custom ? <div key={`card-${i}`}>{custom}</div> : null;
        })}
        {m.stopped ? <p className="agent-note">{texts.messages.stopped}</p> : null}
        {m.tourUnavailable ? <p className="agent-note">{texts.status.tourUnavailable}</p> : null}
        {m.error ? (
          <p className="agent-error" role="alert">
            {errorText(m.error.code, m.error.retryAfter)}
          </p>
        ) : null}
        {empty ? <p className="agent-note">{texts.messages.noAnswer}</p> : null}
        {!m.streaming && m.sources.length > 0 ? renderSources(m.sources) : null}
        {showFeedback ? (
          <div className="agent-feedback" role="group" aria-label={texts.feedback.groupLabel}>
            <button type="button" className="agent-btn" aria-pressed={m.feedback === 1} onClick={() => void sendFeedback(m, 1)}>
              {texts.feedback.useful}
            </button>
            <button type="button" className="agent-btn" aria-pressed={m.feedback === -1} onClick={() => void sendFeedback(m, -1)}>
              {texts.feedback.notUseful}
            </button>
          </div>
        ) : null}
      </li>
    );
  };

  const shownSuggestions = (suggestions ?? []).slice(0, 3);
  const showSuggestions = state.messages.length === 0 && state.status === "idle" && shownSuggestions.length > 0;
  const info = state.retentionDays !== null && Number.isFinite(state.retentionDays) ? texts.info.text(state.retentionDays) : texts.info.textUnknown;

  return (
    <div className="agent-chat" onKeyDown={(e) => void scrollLogOnKey(e, logRef.current)}>
      <div className="agent-chat-header">
        {hideTitle ? null : (
          <h2 id={ownTitleId} className="agent-chat-title">
            {texts.panel.title}
          </h2>
        )}
        <div className="agent-chat-tools">
          <button type="button" className="agent-btn" onClick={resetConversation}>
            {texts.panel.newConversation}
          </button>
          {state.messages.length > 0 ? (
            <button type="button" className="agent-btn" onClick={() => setConfirmingDelete(true)} disabled={confirmingDelete}>
              {texts.panel.deleteConversation}
            </button>
          ) : null}
        </div>
      </div>

      {confirmingDelete ? (
        <div className="agent-confirm" role="group" aria-label={texts.panel.deleteConversation}>
          <p>{texts.panel.deleteQuestion}</p>
          <div className="agent-confirm-actions">
            <button type="button" className="agent-btn agent-btn-danger" onClick={() => void deleteConversation()}>
              {texts.panel.deleteYes}
            </button>
            <button type="button" ref={keepBtnRef} className="agent-btn" onClick={() => setConfirmingDelete(false)}>
              {texts.panel.deleteNo}
            </button>
          </div>
        </div>
      ) : null}

      <p className="agent-info">
        {info} <a href={localizePath(lang, "/confidentialite")}>{texts.info.privacyLink}</a>
      </p>

      {/* aria-live="off" : le rôle `log` annoncerait chaque morceau ; la région dédiée ci-dessous annonce la réponse une fois terminée. */}
      <div
        ref={logRef}
        className="agent-log"
        role="log"
        aria-live="off"
        aria-label={texts.messages.logLabel}
        tabIndex={0}
      >
        {state.status === "loading-history" ? <p className="agent-note">{texts.status.loading}</p> : null}
        {state.historyFailed ? <p className="agent-note">{texts.panel.historyFailed}</p> : null}
        {state.messages.length === 0 && state.status !== "loading-history" ? <p className="agent-empty">{texts.messages.empty}</p> : null}
        {state.messages.length > 0 ? (
          <ol ref={listRef} className="agent-messages">
            {state.messages.map((m) =>
              m.role === "user" ? (
                <li key={m.id} className="agent-msg agent-msg-user">
                  <p className="agent-msg-role">{texts.messages.you}</p>
                  <p className="agent-msg-text">{m.content}</p>
                </li>
              ) : (
                renderAssistant(m)
              ),
            )}
          </ol>
        ) : null}
      </div>

      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>

      {showSuggestions ? (
        <div className="agent-suggestions">
          <p className="agent-suggestions-title">{texts.suggestions.title}</p>
          <ul>
            {shownSuggestions.map((q) => (
              <li key={q}>
                <button type="button" className="agent-btn agent-suggestion" onClick={() => void send(q)}>
                  {q}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {notice ? (
        <p className="agent-error" role="status">
          {notice}
        </p>
      ) : null}

      <form className="agent-form" onSubmit={submit}>
        <label htmlFor={inputId} className="agent-label">
          {texts.input.label}
        </label>
        <textarea
          id={inputId}
          ref={textareaRef}
          className="agent-input"
          rows={2}
          value={input}
          placeholder={texts.input.placeholder}
          aria-describedby={`${hintId} ${counterId}`}
          aria-invalid={tooLong || undefined}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={onKeyDown}
        />
        <div className="agent-form-foot">
          <div className="agent-form-help">
            <p id={hintId} className="agent-hint">
              {texts.input.hint}
            </p>
            <p id={counterId} className="agent-hint agent-counter" data-over={tooLong || undefined}>
              {tooLong
                ? texts.input.tooLong(MAX_MESSAGE_LENGTH)
                : input.length >= COUNTER_FROM
                  ? texts.input.counter(input.length, MAX_MESSAGE_LENGTH)
                  : null}
            </p>
          </div>
          <div className="agent-form-actions">
            <button type="submit" className="agent-btn agent-btn-primary" disabled={!canSend}>
              {texts.input.send}
            </button>
            {busy ? (
              <button type="button" className="agent-btn" onClick={stop}>
                {texts.input.stop}
              </button>
            ) : null}
          </div>
        </div>
      </form>
    </div>
  );
}
