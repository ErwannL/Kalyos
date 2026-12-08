"use client";

import { useRenderState } from "@/hooks/useRenderMode";

export default function Home() {
  const { mode: renderMode, ready } = useRenderState();

  return (
    <>
      <a className="skip-link" href="#contenu">
        Aller au contenu principal
      </a>
      <main id="contenu" className="page" data-render-mode={renderMode}
        data-render-ready={ready ? "true" : "false"}
      >
        <h1>Kalyos</h1>
        <p>
          Le studio derrière nos jeux en cours de création. Le site vitrine arrive bientôt.
        </p>
        <p>
          {renderMode === "3d"
            ? "Affichage 3D disponible (scène à venir)."
            : "Affichage léger activé."}
        </p>
      </main>
    </>
  );
}
