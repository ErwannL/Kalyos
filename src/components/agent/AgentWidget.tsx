"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import "./agent.css";
import type { AgentDictionary } from "@/i18n/agent-fr";
import { splitLang, type Lang } from "@/i18n/config";
import { ASSISTANT_EVENT, MAX_MESSAGE_LENGTH, type AssistantEventDetail } from "@/lib/agents/core/protocol";
import { scrollLogOnKey } from "./log-keys";
import { getSuggestedQuestions } from "@/lib/agents/user/suggestions";

// Le panneau n'est téléchargé qu'au premier clic : avant, la page ne contient que le bouton.
const AgentChat = dynamic(() => import("./AgentChat"), { ssr: false, loading: () => null });

const MOBILE_QUERY = "(max-width: 639.98px)";
const FOCUSABLE = 'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export interface AgentWidgetProps {
  lang: Lang;
  /** Dictionnaire `agent.*`. */
  texts: AgentDictionary;
  /** Racine des routes de l'agent, par exemple `/api/agent/user`. */
  endpoint: string;
  /** Noms des jeux publiés, pour personnaliser les questions suggérées. */
  suggestionContext?: { games: string[] };
}

/** Lanceur flottant du site public : bouton fixe, puis dialogue non modal (plein écran sous 640 px) contenant AgentChat. */
export default function AgentWidget({ lang, texts, endpoint, suggestionContext }: AgentWidgetProps) {
  const [open, setOpen] = useState(false);
  const [everOpened, setEverOpened] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [prefill, setPrefill] = useState<{ text: string; nonce: number } | undefined>(undefined);
  const pathname = usePathname();
  const dialogId = useId();
  const titleId = `${dialogId}-title`;
  const launcherRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  const path = splitLang(pathname ?? "/").path;
  const games = suggestionContext?.games;
  // Recalculé à chaque changement de page.
  const suggestions = useMemo(() => getSuggestedQuestions(lang, path, { games }), [lang, path, games]);

  const openPanel = useCallback(() => {
    setEverOpened(true);
    setOpen(true);
  }, []);

  const closePanel = useCallback(() => {
    setOpen(false);
    launcherRef.current?.focus();
  }, []);

  // Écran étroit : plein écran avec piège de focus.
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const mql = window.matchMedia(MOBILE_QUERY);
    const update = () => setFullscreen(mql.matches);
    update();
    mql.addEventListener("change", update);
    return () => mql.removeEventListener("change", update);
  }, []);

  // Visite guidée : ouvre le panneau et préremplit la question, sans l'envoyer.
  useEffect(() => {
    const onAssistant = (e: Event) => {
      const detail = (e as CustomEvent<AssistantEventDetail>).detail;
      if (!detail || detail.action !== "open") return;
      setEverOpened(true);
      setOpen(true);
      if (typeof detail.question === "string" && detail.question.trim() !== "") {
        const text = detail.question.slice(0, MAX_MESSAGE_LENGTH);
        setPrefill((prev) => ({ text, nonce: (prev?.nonce ?? 0) + 1 }));
      }
    };
    window.addEventListener(ASSISTANT_EVENT, onAssistant);
    return () => window.removeEventListener(ASSISTANT_EVENT, onAssistant);
  }, []);

  // Réouverture : le panneau reste monté (la conversation et un flux en cours survivent), le focus revient dans le champ.
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open && !wasOpen.current) dialogRef.current?.querySelector<HTMLElement>("textarea")?.focus();
    wasOpen.current = open;
  }, [open]);

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    // Bouton Fermer (hors du composant de chat) : PageDown, PageUp, Début, Fin font aussi défiler les messages.
    if (open) scrollLogOnKey(e, dialogRef.current?.querySelector<HTMLElement>(".agent-log") ?? null);
    if (e.key === "Escape") {
      e.stopPropagation();
      closePanel();
      return;
    }
    if (e.key !== "Tab" || !open || !fullscreen || !dialogRef.current) return;
    const items = Array.from(dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => !el.hasAttribute("hidden"));
    const first = items[0];
    const last = items[items.length - 1];
    if (!first || !last) return;
    const active = document.activeElement;
    if (e.shiftKey && (active === first || !dialogRef.current.contains(active))) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (active === last || !dialogRef.current.contains(active))) {
      e.preventDefault();
      first.focus();
    }
  };

  return (
    <div className="agent-widget" data-cube-ignore={open ? "" : undefined} data-open={open || undefined} onKeyDown={onKeyDown}>
      <button
        ref={launcherRef}
        type="button"
        className="agent-launcher"
        data-tour="assistant"
        aria-expanded={open}
        aria-controls={dialogId}
        aria-label={open ? texts.launcher.closeAriaLabel : texts.launcher.ariaLabel}
        onClick={() => (open ? closePanel() : openPanel())}
      >
        <span className="agent-launcher-icon" aria-hidden="true" />
        <span>{texts.launcher.label}</span>
      </button>
      {everOpened ? (
        <div
          ref={dialogRef}
          id={dialogId}
          className="agent-dialog"
          role="dialog"
          aria-labelledby={titleId}
          aria-modal={fullscreen && open ? true : undefined}
          hidden={!open}
        >
          <div className="agent-dialog-header">
            <h2 id={titleId} className="agent-chat-title">
              {texts.panel.title}
            </h2>
            <button type="button" className="agent-btn agent-close" aria-label={texts.panel.closeAriaLabel} onClick={closePanel}>
              {texts.panel.close}
            </button>
          </div>
          <AgentChat endpoint={endpoint} lang={lang} texts={texts} suggestions={suggestions} prefill={prefill} open={open} autoFocus hideTitle />
        </div>
      ) : null}
    </div>
  );
}
