"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { localizePath, type Lang } from "@/i18n/config";
import { getDictionary } from "@/i18n";
import { useRenderState } from "@/hooks/useRenderMode";

// three n'est chargé que si ce composant est rendu (mode 3d uniquement).
const HeroScene = dynamic(() => import("./HeroScene"), { ssr: false });

export default function HomeHero({ lang }: { lang: Lang }) {
  const { mode, ready } = useRenderState();
  const t = getDictionary(lang).home;

  return (
    <section
      className="hero"
      data-render-mode={mode}
      data-render-ready={ready ? "true" : "false"}
      aria-labelledby="hero-titre"
    >
      <div className="hero-bg" aria-hidden="true" />
      {mode === "3d" ? <HeroScene /> : null}
      <div className="hero-content">
        <h1 id="hero-titre">Kalyos</h1>
        <div className="hero-side">
          <p className="hero-lead">{t.heroLead}</p>
          <div className="hero-actions">
            <Link className="btn btn-primary" href={localizePath(lang, "/jeux")}>
              {t.discoverGames}
            </Link>
            <Link className="btn" href={localizePath(lang, "/studio")}>
              {t.theStudio}
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
