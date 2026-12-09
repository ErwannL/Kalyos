"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { localizePath, type Lang } from "@/i18n/config";
import { getDictionary } from "@/i18n";
import { useRenderState } from "@/hooks/useRenderMode";
import {
  CUBE_FACES,
  faceLabel,
  faceToProgress,
  insideProgress,
  progressToScroll,
} from "@/lib/cube/scroll";
import { plainText } from "@/lib/cube/text";
import type { FaceKind, FaceSpec } from "@/lib/cube/textures";
import type { CubePanel } from "./CubeScene";
import "./cube.css";

// three n'est chargé que dans ce chunk, uniquement en mode 3D.
const CubeScene = dynamic(() => import("./CubeScene"), { ssr: false });

export type CubeGame = {
  slug: string;
  name: string;
  genre: string;
  pitch: string;
  status: "en-cours" | "en-projet";
  accentColor: string;
};

export type CubeSections = {
  studio: ReactNode;
  games: ReactNode;
  press: ReactNode;
  newsletter: ReactNode;
};

const ORDER: FaceKind[] = ["logo", "studio", "games", "press", "newsletter"];
const SECTION_KEYS = ["studio", "games", "press", "newsletter"] as const;

function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || !el.tagName) return false;
  return /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable;
}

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

  const [face, setFace] = useState(0);
  const [inside, setInside] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  // Miroir synchrone de l'état pour les écouteurs clavier (pas de fenêtre où ils lisent une valeur périmée).
  const stateRef = useRef({ face: 0, inside: false });
  const trackRef = useRef<HTMLDivElement>(null);
  const a11yRef = useRef<HTMLDivElement>(null);
  const fillRef = useRef<HTMLSpanElement>(null);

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
  const goToFace = useCallback((i: number) => scrollToProgress(faceToProgress(i)), [scrollToProgress]);

  // Navigation clavier : flèches gauche / droite entre les faces (hors champs de saisie).
  useEffect(() => {
    if (mode !== "3d") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || isTyping(e.target)) return;
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      const track = trackRef.current;
      if (!track) return;
      const r = track.getBoundingClientRect();
      if (r.top > window.innerHeight * 0.5 || r.bottom < window.innerHeight * 0.5) return;
      e.preventDefault();
      const { face: f, inside: ins } = stateRef.current;
      if (e.key === "ArrowRight") {
        if (f < CUBE_FACES - 1) goToFace(f + 1);
        else scrollToProgress(insideProgress());
      } else if (ins) {
        goToFace(CUBE_FACES - 1);
      } else if (f > 0) {
        goToFace(f - 1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mode, goToFace, scrollToProgress]);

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

  const openGame = useCallback((slug: string) => {
    a11yRef.current?.querySelector<HTMLAnchorElement>(`a[href$="/jeux/${slug}"]`)?.click();
  }, []);
  const focusNewsletter = () => a11yRef.current?.querySelector<HTMLInputElement>("input[type=email]")?.focus();

  const onProgress = useCallback((p: number) => {
    if (fillRef.current) fillRef.current.style.transform = `scaleX(${p.toFixed(4)})`;
  }, []);
  const onState = useCallback((s: { face: number; inside: boolean }) => {
    stateRef.current = s;
    setFace(s.face);
    setInside(s.inside);
  }, []);
  const onLowFps = useCallback(() => setDegraded(true), []);

  const faceHref = [null, "/studio", "/jeux", "/presse", null] as const;
  const cta = faceHref[face];
  const ctaLabels = [null, t.home.studioMore, t.home.discoverGames, t.home.pressMore, null];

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
              <Link className="btn btn-primary" href={localizePath(lang, "/jeux")}>
                {t.home.discoverGames}
              </Link>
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
            faces={faceSpecs}
            panels={panels}
            watchFps={!render.forced}
            onState={onState}
            onProgress={onProgress}
            onOpenGame={openGame}
            onLowFps={onLowFps}
          />
          <div className="cube-hud">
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
            <div className={inside ? "cube-caption cube-caption--inside" : "cube-caption"}>
              {inside ? (
                <>
                  <p className="cube-caption-title">{c.insideTitle}</p>
                  <p className="cube-caption-hint">{c.insideHint}</p>
                  <Link className="cube-cta" href={localizePath(lang, "/jeux")}>
                    {t.home.allGames}
                  </Link>
                </>
              ) : cta && ctaLabels[face] ? (
                <Link className="cube-cta" href={localizePath(lang, cta)}>
                  {ctaLabels[face]}
                </Link>
              ) : face === CUBE_FACES - 1 ? (
                <button type="button" className="cube-cta" onClick={focusNewsletter}>
                  {c.subscribe}
                </button>
              ) : (
                <p className="cube-caption-hint">{c.scrollHint}</p>
              )}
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
