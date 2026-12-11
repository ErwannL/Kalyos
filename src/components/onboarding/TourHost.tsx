"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { getDictionary } from "@/i18n";
import type { Lang } from "@/i18n/config";
import { loadTourAction, saveTourProgressAction } from "@/lib/onboarding/actions";
import {
  ASSISTANT_EVENT,
  TOUR_EVENT,
  type AssistantEventDetail,
  type Device,
  type HelpOptions,
  type Tour,
  type TourAutostart,
  type TourEventDetail,
  type TourStep,
} from "@/lib/onboarding/types";
import type { ProgressUpdate } from "@/lib/onboarding/types";
import { detectDevice, hrefFor, isExternal, isUsableTarget, nextIndex, placeCard, prevIndex, routeMatches, scrollDelta, visibleSteps, type Rect, type Size } from "./engine";
import { setHelpState, updateHelp } from "./store";
import "./onboarding.css";

/** Durée maximale d'attente de la cible d'une étape (modifiable dans les tests). */
export const TARGET_TIMEOUT_MS = 4000;
const POLL_MS = 100;
/** Délai entre la fermeture de la visite (retour du focus) et l'ouverture de l'assistant. */
const ASK_DELAY_MS = 30;
const SPOT_PAD = 8;
const CHECK = "✓";
const BOX = "○";
const SEP = " · ";

type Props = { lang: Lang; area: "public" | "admin"; persist: boolean; autostart: TourAutostart | null; help: HelpOptions; targetTimeoutMs?: number };
type Phase = "idle" | "loading" | "error" | "tour";

const FOCUSABLE = 'a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])';

const isTyping = (el: Element | null) => !!el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName);

export default function TourHost({ lang, area, persist, autostart, help, targetTimeoutMs = TARGET_TIMEOUT_MS }: Props) {
  const ui = getDictionary(lang).onboarding.ui;
  const router = useRouter();
  const pathname = usePathname();
  const uid = useId();

  const [phase, setPhase] = useState<Phase>("idle");
  const [tour, setTour] = useState<Tour | null>(null);
  const [index, setIndex] = useState(0);
  const [device, setDevice] = useState<Device>("desktop");
  /** Étape prête : route atteinte et cible cherchée (trouvée ou non). */
  const [readyKey, setReadyKey] = useState<string | null>(null);
  const [targetEl, setTargetEl] = useState<Element | null>(null);
  const [rect, setRect] = useState<Rect | null>(null);
  const [cardSize, setCardSize] = useState<Size>({ width: 0, height: 0 });

  const direction = useRef<1 | -1>(1);
  const pushedRoute = useRef<string | null>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const live = useRef({ persist, lang, timeout: targetTimeoutMs });
  useEffect(() => {
    live.current = { persist, lang, timeout: targetTimeoutMs };
  }, [persist, lang, targetTimeoutMs]);

  const step: TourStep | undefined = phase === "tour" && tour ? tour.steps[index] : undefined;
  const stepKey = tour && step ? `${tour.kind}:${index}` : null;
  const ready = stepKey !== null && readyKey === stepKey;
  const activeRect = targetEl && ready ? rect : null;

  const save = useCallback((status: ProgressUpdate["status"], t: Tour, i: number, dev: Device) => {
    if (!live.current.persist) return;
    try {
      void saveTourProgressAction({ tour: t.kind, status, stepId: t.steps[i]?.id ?? "", stepIndex: i, stepCount: t.steps.length, device: dev }).catch(() => undefined);
    } catch {
      // Jamais bloquant : la visite continue même si l'enregistrement échoue.
    }
  }, []);

  const end = useCallback(() => {
    setPhase("idle");
    setTour(null);
    setReadyKey(null);
    setTargetEl(null);
    setRect(null);
    pushedRoute.current = null;
    const back = previousFocus.current;
    previousFocus.current = null;
    const fallback = document.querySelector<HTMLElement>('[data-tour="help-menu"]');
    window.setTimeout(() => (back && back.isConnected ? back : fallback)?.focus(), 0);
  }, []);

  const begin = useCallback((t: Tour, stepIndex: number) => {
    const dev = detectDevice(window);
    const steps = t.steps;
    let i = Math.min(Math.max(stepIndex, 0), steps.length - 1);
    if (steps.length === 0) {
      setPhase("error");
      return;
    }
    // Reprise sur une étape absente de cet appareil : première étape visible ensuite.
    const wanted = steps[i]?.devices;
    if (wanted && !wanted.includes(dev)) {
      const n = nextIndex(steps, i, dev);
      i = n === -1 ? Math.max(prevIndex(steps, i, dev), 0) : n;
    }
    const active = document.activeElement;
    if (!previousFocus.current && active instanceof HTMLElement && active !== document.body) previousFocus.current = active;
    direction.current = 1;
    pushedRoute.current = null;
    setDevice(dev);
    setTour(t);
    setIndex(i);
    setReadyKey(null);
    setTargetEl(null);
    setRect(null);
    setPhase("tour");
  }, []);

  // Étape visible suivante ou précédente ; au-delà des bornes : fin (avant) ou rien (arrière).
  const finish = useCallback(
    (status: "completed" | "skipped" | "paused") => {
      if (!tour) return;
      save(status, tour, index, device);
      if (tour.kind === "user" || tour.kind === "admin") {
        const key = tour.kind === "user" ? "resumeUser" : "resumeAdmin";
        updateHelp({ [key]: status === "paused" ? { stepIndex: index, stepCount: tour.steps.length } : null });
      }
      end();
    },
    [tour, index, device, save, end],
  );

  const go = useCallback(
    (dir: 1 | -1) => {
      if (!tour) return;
      direction.current = dir;
      const n = dir === 1 ? nextIndex(tour.steps, index, device) : prevIndex(tour.steps, index, device);
      if (n === -1) {
        if (dir === 1) finish("completed");
        return;
      }
      setIndex(n);
    },
    [tour, index, device, finish],
  );

  // Montage : état d'aide pour le menu, démarrage automatique.
  useEffect(() => {
    setHelpState({ help, persist, area });
  }, [help, persist, area]);

  const autostarted = useRef(false);
  useEffect(() => {
    if (autostart && !autostarted.current) {
      autostarted.current = true;
      begin(autostart.tour, autostart.stepIndex);
    }
  }, [autostart, begin]);

  // Événement de démarrage (menu Aide, assistant).
  useEffect(() => {
    const onTour = (e: Event) => {
      const detail = (e as CustomEvent<TourEventDetail>).detail;
      if (!detail || !detail.tour) return;
      e.preventDefault();
      const active = document.activeElement;
      if (!previousFocus.current && active instanceof HTMLElement && active !== document.body) previousFocus.current = active;
      setPhase("loading");
      setTour(null);
      loadTourAction(detail.tour, detail.action === "resume").then(
        (res) => (res.status === "ok" ? begin(res.tour, res.stepIndex) : setPhase("error")),
        () => setPhase("error"),
      );
    };
    window.addEventListener(TOUR_EVENT, onTour);
    return () => window.removeEventListener(TOUR_EVENT, onTour);
  }, [begin]);

  // Route puis cible de l'étape courante.
  useEffect(() => {
    if (!tour || !step || !stepKey) return;
    if (step.devices && !step.devices.includes(device)) {
      go(direction.current);
      return;
    }
    if (step.route && !routeMatches(pathname, step.route)) {
      const href = hrefFor(live.current.lang, step.route);
      if (pushedRoute.current !== `${stepKey}:${href}`) {
        pushedRoute.current = `${stepKey}:${href}`;
        router.push(href);
      }
      return;
    }
    if (!step.target) {
      setTargetEl(null);
      setReadyKey(stepKey);
      return;
    }
    const selector = step.target;
    const started = Date.now();
    let cancelled = false;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const look = () => {
      let el: Element | null = null;
      try {
        el = document.querySelector(selector);
      } catch {
        el = null; // sélecteur invalide : traité comme introuvable
      }
      if (isUsableTarget(el)) {
        // Cible en haut de l'écran pour que la carte tienne dessous (ou au-dessus de la feuille sur mobile).
        const delta = scrollDelta(el.getBoundingClientRect(), window.innerHeight, device);
        if (delta !== 0) window.scrollBy({ top: delta, behavior: reduced ? "auto" : "smooth" });
        setTargetEl(el);
        setReadyKey(stepKey);
        return true;
      }
      return false;
    };
    if (look()) return;
    const timer = window.setInterval(() => {
      if (cancelled) return;
      if (look()) window.clearInterval(timer);
      else if (Date.now() - started >= live.current.timeout) {
        window.clearInterval(timer);
        if (step.optional) go(direction.current);
        else {
          setTargetEl(null);
          setReadyKey(stepKey);
        }
      }
    }, POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
    // `go` et `router` changent à chaque rendu d'étape : seule la clé d'étape, la page et l'appareil relancent la recherche.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepKey, pathname, device, phase]);

  // Suivi de la cible (défilement, redimensionnement) par requestAnimationFrame.
  useEffect(() => {
    if (!targetEl || !ready) return;
    let frame = 0;
    let last = "";
    const tick = () => {
      const r = targetEl.getBoundingClientRect();
      const key = `${r.top}|${r.left}|${r.width}|${r.height}`;
      if (key !== last) {
        last = key;
        setRect({ top: r.top, left: r.left, width: r.width, height: r.height });
      }
      frame = window.requestAnimationFrame(tick);
    };
    tick();
    return () => window.cancelAnimationFrame(frame);
  }, [targetEl, ready]);

  // Progression et focus à chaque étape affichée.
  useEffect(() => {
    if (!ready || !tour) return;
    save("in-progress", tour, index, device);
    titleRef.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, stepKey]);

  useLayoutEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setCardSize((prev) => (prev.width === r.width && prev.height === r.height ? prev : { width: r.width, height: r.height }));
  }, [phase, stepKey, ready, device]);

  // Clavier : flèches, Échap, piège de focus. Phase de capture pour devancer le cube 3D.
  useEffect(() => {
    if (phase === "idle") return;
    const onKey = (e: KeyboardEvent) => {
      const handled = () => {
        e.preventDefault();
        e.stopPropagation();
      };
      if (e.key === "Escape") {
        handled();
        if (tour && phase === "tour") finish("paused");
        else end();
        return;
      }
      if (e.key === "Tab" && cardRef.current) {
        const items = Array.from(cardRef.current.querySelectorAll<HTMLElement>(FOCUSABLE));
        if (items.length === 0) return;
        const first = items[0] as HTMLElement;
        const last = items[items.length - 1] as HTMLElement;
        const active = document.activeElement;
        if (!cardRef.current.contains(active)) {
          handled();
          (e.shiftKey ? last : first).focus();
        } else if (e.shiftKey && (active === first || active === titleRef.current)) {
          handled();
          last.focus();
        } else if (!e.shiftKey && active === last) {
          handled();
          first.focus();
        }
        return;
      }
      if ((e.key === "ArrowRight" || e.key === "ArrowLeft") && phase === "tour") {
        if (isTyping(document.activeElement)) return;
        handled();
        go(e.key === "ArrowRight" ? 1 : -1);
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [phase, tour, finish, end, go]);

  // Le cube de la page d'accueil écoute la molette et le toucher sur window : on les arrête au-dessus de la visite.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const stop = (e: Event) => e.stopPropagation();
    const events = ["wheel", "touchstart", "touchmove", "touchend"] as const;
    for (const name of events) root.addEventListener(name, stop, { passive: true });
    return () => {
      for (const name of events) root.removeEventListener(name, stop);
    };
  }, [phase]);

  if (phase === "idle" || typeof document === "undefined") return null;

  const titleId = `${uid}-title`;
  const bodyId = `${uid}-body`;
  const hintId = `${uid}-hint`;

  let content: ReactNode;
  let placementStyle: React.CSSProperties = {};
  let mode: string = "center";

  if (phase !== "tour" || !tour || !step) {
    content =
      phase === "loading" ? (
        <div className="tour-card tour-card-small" ref={cardRef} role="status" style={{ top: "50%", left: "50%" }} data-mode="center">
          <p>{ui.loading}</p>
        </div>
      ) : (
        <div className="tour-card tour-card-small" ref={cardRef} role="dialog" aria-modal="true" aria-label={ui.dialogLabel} data-testid="tour-dialog" style={{ top: "50%", left: "50%" }} data-mode="center">
          <p>{ui.loadError}</p>
          <div className="tour-footer">
            <button type="button" className="secondary tour-btn" onClick={end}>
              {ui.close}
            </button>
          </div>
        </div>
      );
  } else {
    const visible = visibleSteps(tour.steps, device);
    const n = Math.max(visible.indexOf(step), 0) + 1;
    const isFirst = prevIndex(tour.steps, index, device) === -1;
    const isLast = nextIndex(tour.steps, index, device) === -1;
    const paragraphs = device === "mobile" && step.bodyMobile ? step.bodyMobile : step.body;
    const viewport = { width: window.innerWidth, height: window.innerHeight };
    const placement = placeCard(activeRect, cardSize, viewport, device);
    mode = placement.mode;
    placementStyle = placement.mode === "sheet" ? {} : { top: placement.top, left: placement.left };
    // Une question d'exemple ferme la visite (comptée comme terminée : la personne est allée jusqu'à l'assistant et s'en sert)
    // puis ouvre l'assistant prérempli. L'ouverture attend le retour du focus, pour que le widget garde le focus sur son champ.
    const ask = (question: string) => {
      const detail: AssistantEventDetail = { action: "open", question };
      finish("completed");
      window.setTimeout(() => window.dispatchEvent(new CustomEvent(ASSISTANT_EVENT, { detail })), ASK_DELAY_MS);
    };
    content = (
      <div
        ref={cardRef}
        className="tour-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        data-testid="tour-dialog"
        data-tour-kind={tour.kind}
        data-step-id={step.id}
        data-mode={placement.mode}
        data-ready={ready ? "true" : "false"}
        style={placementStyle}
      >
        <div className="tour-head">
          <p className="tour-meta">{`${tour.title}${SEP}${ui.stepOf(n, visible.length)}`}</p>
          <button type="button" className="tour-close" aria-label={ui.close} onClick={() => finish("paused")}>
            <span aria-hidden="true">×</span>
          </button>
        </div>
        <h2 id={titleId} ref={titleRef} tabIndex={-1} className="tour-title">
          {step.title}
        </h2>
        <div id={bodyId} className="tour-body">
          {paragraphs.map((p, i) => (
            <p key={i}>{p}</p>
          ))}
        </div>
        {step.items && step.items.length > 0 && (
          <ul className="tour-items">
            {step.items.map((item) => {
              // Avec hrefLabel, le nom reste visible et le lien est un appel distinct.
              const separateLink = Boolean(item.href && item.hrefLabel);
              let link: ReactNode = null;
              if (item.href) {
                const label = item.hrefLabel ?? item.label;
                link = isExternal(item.href) ? (
                  <a href={item.href} target="_blank" rel="noopener noreferrer" className={separateLink ? "tour-link" : undefined}>
                    {label}
                    <span className="sr-only"> {ui.externalLink}</span>
                  </a>
                ) : (
                  <Link href={hrefFor(lang, item.href)} className={separateLink ? "tour-link" : undefined}>
                    {label}
                  </Link>
                );
              }
              const text: ReactNode = separateLink || !link ? <strong className="tour-item-name">{item.label}</strong> : link;
              return (
                <li key={item.id} className={step.checklist ? "tour-check" : undefined}>
                  {step.checklist && (
                    <>
                      <span aria-hidden="true" className="tour-mark" data-done={item.done ? "true" : "false"}>
                        {item.done ? CHECK : BOX}
                      </span>
                      <span className="sr-only">{item.done ? ui.done : ui.todo} : </span>
                    </>
                  )}
                  {text}
                  {item.detail && <span className="tour-detail"> {item.detail}</span>}
                  {separateLink && <> {link}</>}
                </li>
              );
            })}
          </ul>
        )}
        {step.questions && step.questions.length > 0 && (
          <div className="tour-questions">
            <p id={hintId} className="tour-hint">
              {ui.askAssistant}
            </p>
            <ul>
              {step.questions.map((q) => (
                <li key={q}>
                  <button type="button" className="secondary tour-question" aria-describedby={hintId} onClick={() => ask(q)}>
                    {q}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="tour-footer">
          <button type="button" className="secondary tour-btn" onClick={() => go(-1)} disabled={isFirst}>
            {ui.previous}
          </button>
          <button type="button" className="btn btn-primary tour-btn" onClick={() => go(1)}>
            {isLast ? ui.finish : ui.next}
          </button>
          <button type="button" className="tour-skip" onClick={() => finish("skipped")}>
            {ui.skip}
          </button>
        </div>
        {device === "desktop" && <p className="tour-keys">{ui.keyboardHint}</p>}
      </div>
    );
    if (phase === "tour" && !ready) content = null;
  }

  return createPortal(
    <div ref={rootRef} className="tour-root" data-device={device} data-mode={mode}>
      <div className="tour-blocker" data-dim={activeRect ? "false" : "true"} />
      {activeRect && (
        <div
          className="tour-spotlight"
          data-testid="tour-spotlight"
          style={{ top: activeRect.top - SPOT_PAD, left: activeRect.left - SPOT_PAD, width: activeRect.width + SPOT_PAD * 2, height: activeRect.height + SPOT_PAD * 2 }}
        />
      )}
      {content}
    </div>,
    document.body,
  );
}
