import { userAssistantEnabled } from "@/lib/agents/user/enabled";

/**
 * Fonctionnalités du site annoncées par le « Quoi de neuf » (chapitre 3). Un compte qui a déjà vu le site voit une
 * fonctionnalité comme « nouvelle » dès qu'elle apparaît dans cette liste après son dernier passage : ajouter une entrée
 * (et son texte dans `onboarding.features` des dictionnaires) dans la PR qui livre la fonctionnalité.
 *
 * `href` : page où la découvrir (sans préfixe de langue). `available` : présente dans ce déploiement (par défaut, oui),
 * évaluée à chaque requête.
 */
export type SiteFeature = { id: FeatureId; href?: string; available?: () => boolean };

export type FeatureId = "guided-tour" | "whats-new" | "assistant";

const ALL_FEATURES: SiteFeature[] = [
  { id: "guided-tour" },
  { id: "whats-new" },
  // Même condition que le rendu du widget dans le layout : clé d'API et AGENT_USER_ENABLED=1 (ou modèle factice hors production).
  { id: "assistant", available: () => userAssistantEnabled() },
];

/** Fonctionnalités présentes dans ce déploiement, dans l'ordre de la liste. */
export function siteFeatures(): SiteFeature[] {
  return ALL_FEATURES.filter((f) => f.available?.() ?? true);
}
