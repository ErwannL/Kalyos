"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { localizePath, type Lang } from "@/i18n/config";
import { getDictionary } from "@/i18n";
import { useRenderState } from "@/hooks/useRenderMode";
import {
  LAST_STOP,
  WHEEL_CONFIG,
  initialWheelState,
  isWheelLocked,
  nextStop,
  progressToStop,
  stopToProgress,
  stopToRestore,
  swipeStep,
  wheelDeltaPx,
  wheelStep,
} from "@/lib/cube/gesture";
import { CUBE_FACES, faceLabel, progressToScroll, trackProgress } from "@/lib/cube/scroll";
import { plainText } from "@/lib/cube/text";
import type { FaceKind, FaceSpec } from "@/lib/cube/textures";
import type { CubePanel } from "./CubeScene";
import type { GameStatus } from "@/db/schema";
import "./cube.css";

// three n'est chargé que dans ce chunk, uniquement en mode 3D.
const CubeScene = dynamic(() => import("./CubeScene"), { ssr: false });

export type CubeGame = {
  slug: string;
  name: string;
  genre: string;
  pitch: string;
  status: GameStatus;
  accentColor: string;
  /** Site du projet (Kalyos n'a plus de page par jeu) ; `null` : projet provisoire, non cliquable. */
  href: string | null;
  /** Lien « Voir sur GitHub » autorisé (case cochée ET dernier audit accepté), sinon absent. Voir getPublicRepoLinks. */
  githubUrl?: string;
};

export type CubeSections = {
  studio: ReactNode;
  games: ReactNode;
  press: ReactNode;
  newsletter: ReactNode;
};

const ORDER: FaceKind[] = ["logo", "studio", "games", "press", "newsletter"];
const SECTION_KEYS = ["studio", "games", "press", "newsletter"] as const;

/** Durée pendant laquelle le dernier arrêt demandé fait foi (la rotation douce est en cours). */
const NAV_MEMORY_MS = 900;

function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || !el.tagName) return false;
  return /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable;
}

/** Zone qui gère ses propres gestes : panneau d'accessibilité du cube ou widget ouvert marqué `data-cube-ignore` (assistant). */
function ignoredArea(target: EventTarget | null): Element | null {
  return (target as Element | null)?.closest?.(".cube-a11y, [data-cube-ignore]") ?? null;
}

/** Vrai si un élément entre `target` et `area` (compris) peut encore défiler dans le sens `dir` (+1 : vers le bas). */
function scrollsInside(target: EventTarget | null, area: Element, dir: number): boolean {
  for (let el = target as Element | null; el; el = el.parentElement) {
    const room = dir > 0 ? el.scrollHeight - el.clientHeight - el.scrollTop : el.scrollTop;
    if (room > 1 && /auto|scroll/.test(getComputedStyle(el).overflowY)) return true;
    if (el === area) break;
  }
  return false;
}

/** Clé de l'arrêt du cube dans `history.state` : chaque entrée d'historique garde le sien (retour depuis un jeu, rechargement). */
const HISTORY_KEY = "kalyosCubeStop";

export default function CubeHome({
  lang,
  studioText,
  games,
  sections,
}: {
  lang: Lang;
  studioText: string;
  games: CubeGame[];
  sections: CubeSections;
}) {
  const render = useRenderState();
  const [degraded, setDegraded] = useState(false);
  const mode = degraded ? "lite" : render.mode;
  const t = getDictionary(lang);
  const c = t.home.cube;
  const router = useRouter();

  const [face, setFace] = useState(0);
  const [inside, setInside] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const trackRef = useRef<HTMLDivElement>(null);
  const a11yRef = useRef<HTMLDivElement>(null);
  const fillRef = useRef<HTMLSpanElement>(null);
  const hudRef = useRef<HTMLDivElement>(null);

  const faceSpecs = useMemo<FaceSpec[]>(() => {
    const names = c.faces;
    const base = (i: number, kind: FaceKind): Omit<FaceSpec, "title" | "body" | "items" | "cta"> => ({
      kind,
      label: faceLabel(i),
      name: names[kind],
    });
    return [
      { ...base(0, "logo"), title: "Kalyos", body: t.home.heroLead, items: [], cta: `↓ ${c.scrollHint}` },
      { ...base(1, "studio"), title: t.home.studioTitle, body: plainText(studioText), items: [], cta: `→ ${t.home.studioMore}` },
      {
        ...base(2, "games"),
        title: t.home.gamesTitle,
        body: "",
        items: games.map((g) => g.name),
        cta: `→ ${t.home.discoverGames}`,
      },
      { ...base(3, "press"), title: t.home.pressTitle, body: t.home.pressIntro, items: [], cta: `→ ${t.home.pressMore}` },
      { ...base(4, "newsletter"), title: t.home.newsletterTitle, body: t.home.newsletterIntro, items: [], cta: `→ ${c.subscribe}` },
    ];
  }, [c, t, studioText, games]);

  const panels = useMemo<CubePanel[]>(
    () =>
      games.map((g, i) => ({
        slug: g.slug,
        href: g.href,
        spec: {
          name: g.name,
          genre: g.genre,
          pitch: g.pitch,
          status: t.status[g.status],
          accent: g.accentColor,
          index: String(i + 1).padStart(2, "0"),
        },
      })),
    [games, t],
  );

  const scrollToProgress = useCallback((p: number) => {
    const track = trackRef.current;
    if (!track) return;
    const top = track.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({
      top: progressToScroll(p, top, track.offsetHeight, window.innerHeight),
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
  }, []);
  // Arrêts : 0 à 4 = faces, 5 = scène intérieure. Le dernier arrêt demandé fait foi pendant la rotation douce.
  const navRef = useRef({ stop: 0, time: -Infinity });
  const goToStop = useCallback(
    (stop: number) => {
      navRef.current = { stop, time: performance.now() };
      scrollToProgress(stopToProgress(stop));
    },
    [scrollToProgress],
  );
  const goToFace = goToStop;
  const currentStop = useCallback((): number => {
    const nav = navRef.current;
    if (performance.now() - nav.time < NAV_MEMORY_MS) return nav.stop;
    const track = trackRef.current;
    if (!track) return 0;
    const top = track.getBoundingClientRect().top + window.scrollY;
    return progressToStop(trackProgress(window.scrollY, top, track.offsetHeight, window.innerHeight));
  }, []);

  // La 3D remplace la version légère après coup : on se pose sur l'arrêt quitté (ou le plus proche), jamais entre deux.
  useLayoutEffect(() => {
    if (mode !== "3d") return;
    const track = trackRef.current;
    if (!track) return;
    const top = track.getBoundingClientRect().top + window.scrollY;
    const progress = trackProgress(window.scrollY, top, track.offsetHeight, window.innerHeight);
    const stop = stopToRestore((window.history.state as Record<string, unknown> | null)?.[HISTORY_KEY], progress);
    if (stop === null) return;
    window.scrollTo({ top: progressToScroll(stopToProgress(stop), top, track.offsetHeight, window.innerHeight), behavior: "instant" });
  }, [mode]);

  // Navigation clavier (hors champs de saisie) : flèches droite / bas et Page suivante avancent d'une face, gauche / haut
  // et Page précédente reculent. Aux bords (haut du cube, scène intérieure), haut / bas et Page rendent la main au
  // défilement natif.
  useEffect(() => {
    if (mode !== "3d") return;
    const FORWARD = ["ArrowRight", "ArrowDown", "PageDown"];
    const BACKWARD = ["ArrowLeft", "ArrowUp", "PageUp"];
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || isTyping(e.target) || ignoredArea(e.target)) return;
      const step = FORWARD.includes(e.key) ? 1 : BACKWARD.includes(e.key) ? -1 : 0;
      if (step === 0) return;
      const track = trackRef.current;
      if (!track) return;
      const r = track.getBoundingClientRect();
      if (r.top > window.innerHeight * 0.5 || r.bottom < window.innerHeight * 0.5) return;
      const next = nextStop(currentStop(), step);
      const horizontal = e.key === "ArrowRight" || e.key === "ArrowLeft";
      if (next === null && !horizontal) return;
      e.preventDefault();
      if (next !== null) goToStop(next);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mode, goToStop, currentStop]);

  // Molette, trackpad et tactile : un geste = une face (logique pure dans src/lib/cube/gesture.ts). Le défilement natif
  // n'est intercepté que lorsque la scène occupe l'écran, et rendu aux bords (avant la face 01, après la scène intérieure).
  useEffect(() => {
    if (mode !== "3d") return;
    let wheel = initialWheelState();
    let touch: { x: number; y: number; time: number } | null = null;
    let panelTouch: { y: number; area: Element } | null = null;
    const engaged = () => {
      const track = trackRef.current;
      if (!track) return false;
      const r = track.getBoundingClientRect();
      return r.top <= 1 && r.bottom >= window.innerHeight - 1;
    };
    // Un panneau ouvert défile normalement, mais arrivé au bout il n'entraîne pas la page : le cube glisserait derrière lui.
    const leaksOut = (target: EventTarget | null, area: Element, dir: number) => engaged() && !scrollsInside(target, area, dir);
    const atEdge = (stop: number, dir: number) => (dir < 0 && stop === 0) || (dir > 0 && stop === LAST_STOP);

    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.defaultPrevented) return;
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      const area = ignoredArea(e.target);
      if (area) {
        if (e.cancelable && leaksOut(e.target, area, Math.sign(e.deltaY))) e.preventDefault();
        return;
      }
      if (!engaged()) {
        wheel = initialWheelState();
        return;
      }
      const dir = Math.sign(wheelDeltaPx(e.deltaY, e.deltaMode, window.innerHeight)) as -1 | 0 | 1;
      const stop = currentStop();
      // Au bord et hors d'un geste en cours : on laisse défiler la page. Pendant un geste, l'inertie est absorbée.
      if (atEdge(stop, dir) && !isWheelLocked(wheel, e.timeStamp, dir)) {
        wheel = initialWheelState();
        return;
      }
      e.preventDefault();
      const r = wheelStep(wheel, { deltaY: e.deltaY, deltaMode: e.deltaMode, time: e.timeStamp }, WHEEL_CONFIG, window.innerHeight);
      wheel = r.state;
      const next = nextStop(stop, r.step);
      if (next !== null) goToStop(next);
    };

    const onTouchStart = (e: TouchEvent) => {
      const p = e.touches[0];
      const single = e.touches.length === 1 && p ? { x: p.clientX, y: p.clientY, time: e.timeStamp } : null;
      const area = ignoredArea(e.target);
      touch = single && !area && engaged() ? single : null;
      panelTouch = single && area ? { y: single.y, area } : null;
    };
    const onTouchMove = (e: TouchEvent) => {
      const p = e.touches[0];
      if (panelTouch && p && e.touches.length === 1) {
        const dir = Math.sign(panelTouch.y - p.clientY);
        if (dir !== 0 && e.cancelable && leaksOut(e.target, panelTouch.area, dir)) e.preventDefault();
        return;
      }
      if (!touch || !p || e.touches.length !== 1) return;
      const stop = currentStop();
      const dy = touch.y - p.clientY;
      if (stop === 0 || stop === LAST_STOP) {
        // Au bord, on attend de connaître le sens : vers l'extérieur, le défilement natif reprend.
        if (Math.abs(dy) < 4) return;
        if (atEdge(stop, Math.sign(dy))) {
          touch = null;
          return;
        }
      }
      if (e.cancelable) e.preventDefault();
    };
    const onTouchEnd = (e: TouchEvent) => {
      const p = e.changedTouches[0];
      const start = touch;
      touch = null;
      panelTouch = null;
      if (!start || !p) return;
      const next = nextStop(currentStop(), swipeStep(start, { x: p.clientX, y: p.clientY, time: e.timeStamp }));
      if (next !== null) goToStop(next);
    };
    const onTouchCancel = () => {
      touch = null;
      panelTouch = null;
    };

    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: false });
    window.addEventListener("touchend", onTouchEnd, { passive: true });
    window.addEventListener("touchcancel", onTouchCancel, { passive: true });
    return () => {
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("touchend", onTouchEnd);
      window.removeEventListener("touchcancel", onTouchCancel);
    };
  }, [mode, goToStop, currentStop]);

  // Le focus d'un contenu réel fait pivoter le cube vers sa face.
  const onFocusContent = (e: React.FocusEvent<HTMLElement>) => {
    const idx = (e.target as HTMLElement).closest<HTMLElement>("[data-face-index]")?.dataset.faceIndex;
    if (idx !== undefined) goToFace(Number(idx));
    // Le panneau reste ouvert (ex. message de confirmation après l'envoi du formulaire) jusqu'à sa fermeture.
    setPanelOpen(true);
  };
  const closePanel = () => {
    setPanelOpen(false);
    (document.activeElement as HTMLElement | null)?.blur();
  };

  // Panneau de la scène intérieure : le site du projet (pas de page de jeu sur Kalyos).
  const openGame = useCallback(
    (slug: string) => {
      const href = games.find((g) => g.slug === slug)?.href;
      if (href) window.location.assign(href);
    },
    [games],
  );
  const focusNewsletter = useCallback(() => a11yRef.current?.querySelector<HTMLInputElement>("input[type=email]")?.focus(), []);
  // Les panneaux sont peints dans la scène 3D : les liens GitHub sont donc de vrais liens, sous la grille des projets.
  const githubGames = games.filter((g) => g.githubUrl);
  const enterGames = useCallback(() => goToStop(LAST_STOP), [goToStop]);

  // Clic sur une face du cube : même action que son appel à l'action (peint dans la texture, donc sans lien DOM).
  const onFaceClick = useCallback(
    (f: number) => {
      const kind = ORDER[f];
      if (kind === "logo") goToStop(1);
      else if (kind === "studio") router.push(localizePath(lang, "/studio"));
      else if (kind === "games") enterGames();
      else if (kind === "press") router.push(localizePath(lang, "/presse"));
      else if (kind === "newsletter") focusNewsletter();
    },
    [goToStop, router, lang, enterGames, focusNewsletter],
  );

  const onProgress = useCallback((p: number) => {
    if (fillRef.current) fillRef.current.style.transform = `scaleX(${p.toFixed(4)})`;
  }, []);
  const onState = useCallback((s: { face: number; inside: boolean }) => {
    setFace(s.face);
    setInside(s.inside);
    const stop = s.inside ? LAST_STOP : s.face;
    const state = window.history.state as Record<string, unknown> | null;
    if (state?.[HISTORY_KEY] === stop) return;
    try {
      window.history.replaceState({ ...state, [HISTORY_KEY]: stop }, "");
    } catch {
      // Safari limite le nombre d'écritures : au retour, le cube se posera sur l'arrêt le plus proche.
    }
  }, []);
  const onLowFps = useCallback(() => setDegraded(true), []);

  // Appels à l'action du bandeau : liens réels vers les pages qui restent sur Kalyos (studio, presse).
  const faceHref = [null, "/studio", null, "/presse", null] as const;
  const cta = faceHref[face];
  const ctaLabels = [null, t.home.studioMore, null, t.home.pressMore, null];

  const contents = SECTION_KEYS.map((key, i) => ({ key, index: i + 1, node: sections[key] }));

  if (mode !== "3d") {
    return (
      <div className="cube-home" data-render-mode="lite" data-render-ready={render.ready ? "true" : "false"}>
        <section className="hero cube-lite-hero" aria-labelledby="hero-titre">
          <div className="hero-bg" aria-hidden="true" />
          <div className="hero-content">
            <span className="cube-label" aria-hidden="true">
              {faceLabel(0)}
            </span>
            <h1 id="hero-titre">Kalyos</h1>
            <p className="hero-lead">{t.home.heroLead}</p>
            <div className="hero-actions">
              <a className="btn btn-primary" href="#jeux-titre">
                {t.home.discoverGames}
              </a>
              <Link className="btn" href={localizePath(lang, "/studio")}>
                {t.home.theStudio}
              </Link>
            </div>
          </div>
        </section>
        {contents.map(({ key, index, node }) => (
          <div key={key} className="section cube-face-card" data-face-index={index}>
            <span className="cube-label" aria-hidden="true">
              {faceLabel(index)}
            </span>
            {node}
          </div>
        ))}
      </div>
    );
  }

  return (
    <div
      className="cube-home"
      data-render-mode="3d"
      data-render-ready="true"
      data-cube-face={face}
      data-cube-inside={inside ? "true" : "false"}
    >
      <div className="cube-track" ref={trackRef}>
        <div className="cube-stage">
          <CubeScene
            trackRef={trackRef}
            hudRef={hudRef}
            faces={faceSpecs}
            panels={panels}
            watchFps={!render.forced}
            onState={onState}
            onProgress={onProgress}
            onOpenGame={openGame}
            onFaceClick={onFaceClick}
            onLowFps={onLowFps}
          />
          <div className="cube-hud" ref={hudRef}>
            <h1 className="cube-wordmark" id="hero-titre">
              Kalyos
            </h1>
            <nav className="cube-progress" aria-label={c.progress}>
              <span className="cube-counter" role="status">
                <span className="cube-counter-num">{faceLabel(face)}</span>
                <span className="cube-counter-name">{inside ? c.insideTitle : c.faces[ORDER[face] ?? "logo"]}</span>
              </span>
              <ol className="cube-dots">
                {ORDER.map((kind, i) => (
                  <li key={kind}>
                    <button
                      type="button"
                      className="cube-dot"
                      aria-label={c.goTo(c.faces[kind])}
                      aria-current={i === face ? "step" : undefined}
                      onClick={() => goToFace(i)}
                    />
                  </li>
                ))}
              </ol>
              <span className="cube-bar" aria-hidden="true">
                <span className="cube-bar-fill" ref={fillRef} />
              </span>
            </nav>
            {inside ? null : (
              <div className="cube-caption">
                {cta && ctaLabels[face] ? (
                  <Link className="cube-cta" href={localizePath(lang, cta)}>
                    {ctaLabels[face]}
                  </Link>
                ) : ORDER[face] === "games" ? (
                  <button type="button" className="cube-cta" onClick={enterGames}>
                    {t.home.discoverGames}
                  </button>
                ) : face === CUBE_FACES - 1 ? (
                  <button type="button" className="cube-cta" onClick={focusNewsletter}>
                    {c.subscribe}
                  </button>
                ) : (
                  <p className="cube-caption-hint">{c.scrollHint}</p>
                )}
              </div>
            )}
            {/* Toujours présente (inerte et invisible hors de la scène intérieure) : la scène mesure sa hauteur pour placer les projets
                au-dessus avant d'y entrer. */}
            <div className="cube-caption cube-caption--inside" inert={!inside}>
              <p className="cube-caption-title">{c.insideTitle}</p>
              <p className="cube-caption-hint">{c.insideHint}</p>
              {githubGames.length > 0 ? (
                <p className="cube-github">
                  <span aria-hidden="true">{t.gameGithub.view}</span>
                  {githubGames.map((g) => (
                    <a key={g.slug} href={g.githubUrl} rel="noopener noreferrer" aria-label={t.gameGithub.label(g.name)}>
                      {g.name}
                    </a>
                  ))}
                </p>
              ) : null}
            </div>
            <p className="cube-keys" aria-hidden="true">
              {c.keyboardHint}
            </p>
          </div>
        </div>
      </div>
      {/* Contenu réel des faces : lisible au clavier et au lecteur d'écran, affiché en panneau quand il a le focus. */}
      <div
        className="cube-a11y"
        ref={a11yRef}
        role="region"
        aria-label={c.contentPanel}
        data-open={panelOpen ? "true" : "false"}
        onFocus={onFocusContent}
        onKeyDown={(e) => {
          if (e.key === "Escape") closePanel();
        }}
      >
        <button type="button" className="cube-close" onClick={closePanel}>
          {c.closePanel}
        </button>
        {contents.map(({ key, index, node }) => (
          <div key={key} className="section cube-a11y-section" data-face-index={index}>
            {node}
          </div>
        ))}
      </div>
    </div>
  );
}
