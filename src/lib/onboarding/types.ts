/**
 * Contrat de la visite guidée (chapitre 3), partagé entre le serveur (génération des étapes à partir des données en direct)
 * et le moteur client (src/components/onboarding). Tout est sérialisable : une visite passe du serveur au client en props
 * ou par Server Action. Les textes sont déjà traduits (langue de la page, ou préférence du staff dans l'admin).
 */
import type { TourKind, TourStatus } from "@/db/schema";

export type { TourKind, TourStatus };

export type Device = "desktop" | "mobile";

/** Élément de liste d'une étape : un projet, une fonctionnalité, une case de la checklist de démarrage. */
export type TourItem = {
  /** Identifiant stable (clé React, tests). */
  id: string;
  label: string;
  /** Précision affichée après le libellé (statut, date, chiffre). */
  detail?: string;
  /** Lien interne sans préfixe de langue (« /compte ») ou URL absolue externe (site d'un projet). */
  href?: string;
  /** Libellé du lien, si différent du libellé de l'élément. */
  hrefLabel?: string;
  /** Checklist de démarrage seulement : case déjà faite d'après les données du compte. */
  done?: boolean;
};

export type TourStep = {
  /** Identifiant stable, enregistré dans la progression (mesure de l'étape abandonnée). Ex. « welcome », « project-ascendrya ». */
  id: string;
  /**
   * Page de l'étape, sans préfixe de langue (« / », « /compte », « /admin/jeux »). Le moteur y navigue si la page courante est
   * différente. Absent : l'étape s'affiche sur la page courante.
   */
  route?: string;
  /** Sélecteur CSS de l'élément à surligner (de préférence `[data-tour="…"]`). Absent ou introuvable : carte centrée. */
  target?: string;
  /** Vrai : si `target` reste introuvable (fonctionnalité absente de la page), l'étape est sautée au lieu d'être centrée. */
  optional?: boolean;
  /** Appareils sur lesquels l'étape s'affiche (défaut : tous). */
  devices?: Device[];
  title: string;
  /** Paragraphes. */
  body: string[];
  /** Variante des paragraphes sur mobile (gestes tactiles au lieu du clavier, par exemple). */
  bodyMobile?: string[];
  items?: TourItem[];
  /** Les éléments sont une checklist (cases cochées / à faire). */
  checklist?: boolean;
  /**
   * Questions d'exemple pour l'assistant : chaque bouton envoie
   * `window.dispatchEvent(new CustomEvent("kalyos:assistant", { detail: { action: "open", question } }))`.
   */
  questions?: string[];
};

export type Tour = {
  kind: TourKind;
  /** Titre court de la visite (bandeau de la carte, menu « Aide »). */
  title: string;
  steps: TourStep[];
};

/** Visite à démarrer automatiquement au chargement de la page, et où la reprendre. */
export type TourAutostart = {
  tour: Tour;
  /** Étape de reprise (0 : début). */
  stepIndex: number;
};

/** Ce que le menu « Aide » peut proposer pour le compte connecté. */
export type HelpOptions = {
  /** Visite utilisateur fermée en cours de route : reprise possible à cette étape. */
  resumeUser: { stepIndex: number; stepCount: number } | null;
  /** Membre du staff dans l'admin : la visite admin est proposée. */
  admin: boolean;
  /** Reprise de la visite admin fermée en cours de route. */
  resumeAdmin: { stepIndex: number; stepCount: number } | null;
};

/** Libellés du moteur et du menu « Aide » (dictionnaire `onboarding.ui`, dans la langue de la page). */
export type TourUiLabels = {
  dialogLabel: string;
  stepOf: (current: number, total: number) => string;
  next: string;
  previous: string;
  finish: string;
  skip: string;
  close: string;
  later: string;
  askAssistant: string;
  done: string;
  todo: string;
  externalLink: string;
  keyboardHint: string;
  help: string;
  helpMenu: string;
  startUserTour: string;
  resumeUserTour: (step: number, total: number) => string;
  startAdminTour: string;
  resumeAdminTour: (step: number, total: number) => string;
  whatsNew: string;
  nothingNew: string;
  loading: string;
  loadError: string;
};

/**
 * Événements `window` (CustomEvent) partagés avec les autres chantiers :
 * - `kalyos:tour` { action: "start" | "resume", tour: TourKind } : démarre ou reprend une visite (menu « Aide », agent
 *   utilisateur pour « comment ça marche ? »). Le moteur appelle `preventDefault()` quand il prend la demande en charge.
 * - `kalyos:assistant` { action: "open", question?: string } : ouvre le widget de l'agent utilisateur, question préremplie.
 */
export const TOUR_EVENT = "kalyos:tour";
export const ASSISTANT_EVENT = "kalyos:assistant";
export type TourEventDetail = { action: "start" | "resume"; tour: TourKind };
export type AssistantEventDetail = { action: "open"; question?: string };

/** Enregistrement de la progression (Server Action), validé côté serveur. Le compte vient toujours de la session. */
export type ProgressUpdate = {
  tour: TourKind;
  status: TourStatus;
  stepId: string;
  stepIndex: number;
  stepCount: number;
  device: Device;
};
