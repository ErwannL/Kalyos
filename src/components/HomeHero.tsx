"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRenderState } from "@/hooks/useRenderMode";

// three n'est chargé que si ce composant est rendu (mode 3d uniquement).
const HeroScene = dynamic(() => import("./HeroScene"), { ssr: false });

export default function HomeHero() {
  const { mode, ready } = useRenderState();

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
        <p className="hero-lead">
          Studio de jeux vidéo indépendant. Des mondes à explorer, construits à trois.
        </p>
        <div className="hero-actions">
          <Link className="btn btn-primary" href="/jeux">
            Découvrir nos jeux
          </Link>
          <Link className="btn" href="/studio">
            Le studio
          </Link>
        </div>
      </div>
    </section>
  );
}
