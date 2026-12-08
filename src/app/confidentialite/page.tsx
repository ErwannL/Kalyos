import type { Metadata } from "next";

export const metadata: Metadata = { title: "Confidentialité" };

export default function Confidentialite() {
  return (
    <article className="section">
      <h1>Politique de confidentialité</h1>
      <p className="prose">Texte provisoire, à compléter.</p>
      <p className="prose">
        Ce site ne collecte actuellement aucune donnée personnelle. La politique complète
        (finalités, durées, droits RGPD) sera rédigée avant l&apos;ouverture de comptes ou de
        formulaires.
      </p>
    </article>
  );
}
