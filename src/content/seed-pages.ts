/** Textes initiaux des pages, utilisés uniquement par le seed (ensuite édités depuis l'admin). */
import { STUDIO_TEXTE } from "./games";

export type SeedPage = { slug: string; title: string; body: string };

export const SEED_PAGES: SeedPage[] = [
  {
    slug: "studio",
    title: "Le studio",
    body: `${STUDIO_TEXTE}

## L'équipe

- Erwann
- Ti Pierre
- Akan

[Voir nos jeux](/jeux)`,
  },
  {
    slug: "mentions-legales",
    title: "Mentions légales",
    body: `Texte provisoire, à compléter.

Éditeur : studio Kalyos (Erwann, Ti Pierre et Akan). Hébergeur, directeur de la publication et coordonnées : à compléter.`,
  },
  {
    slug: "confidentialite",
    title: "Politique de confidentialité",
    body: `Texte provisoire, à compléter.

Ce site ne collecte actuellement aucune donnée personnelle. La politique complète (finalités, durées, droits RGPD) sera rédigée avant l'ouverture de comptes ou de formulaires.`,
  },
];
