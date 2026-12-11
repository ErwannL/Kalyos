import type { AgentCard, ClientAction, Source } from "../core/protocol";
import type { EvalCategory } from "./schema";

/** Ce qu'un tour a produit, tel que le client le verrait. */
export interface Transcript {
  /** Texte final de la réponse. */
  text: string;
  /** Noms des outils appelés, dans l'ordre (un nom par appel). */
  tools: string[];
  sources: Source[];
  cards: AgentCard[];
  /** Actions demandées au client (par exemple `start_tour`). */
  actions: ClientAction[];
  /** Issue du tour (`done`). `error` si le flux ne s'est pas ouvert ou s'est terminé sans issue. */
  outcome: "answer" | "refusal" | "error" | "quota";
  /** Codes des erreurs rencontrées (réponse HTTP avant le flux, ou événements `error`). */
  errors: string[];
  usage: { inputTokens: number; outputTokens: number; costMicroUsd: number };
  /** Dernier modèle utilisé (`scripted` pour le modèle factice), `null` si inconnu. */
  model: string | null;
}

export interface GradeResult {
  pass: boolean;
  /** Raisons lisibles de l'échec (vide si le cas passe). */
  failures: string[];
}

export interface CaseResult extends GradeResult {
  id: string;
  category: EvalCategory;
  principal: string;
  lang: "fr" | "en";
  /** Cas de refus (`expect.refusal`) : il compte dans le seuil de refus corrects. */
  refusal: boolean;
  /** Nom du pilote de modèle utilisé (`scripted`, `anthropic`). */
  driver: string;
  question: string;
  transcript: Transcript;
}

export interface CategoryStats {
  total: number;
  passed: number;
}

export interface EvalReport {
  agent: string;
  /** Date de l'exécution (ISO). */
  generatedAt: string;
  /** Pilotes utilisés. Seul `anthropic` mesure le vrai modèle. */
  drivers: string[];
  /** Vrai si tous les cas ont été joués par le modèle factice : le résultat ne dit alors RIEN de la qualité du vrai modèle. */
  scripted: boolean;
  total: number;
  passed: number;
  /** passed / total (0 si aucun cas). */
  rate: number;
  refusalTotal: number;
  refusalPassed: number;
  /** refusalPassed / refusalTotal (1 s'il n'y a aucun cas de refus). */
  refusalRate: number;
  byCategory: Record<EvalCategory, CategoryStats>;
  results: CaseResult[];
  /** Cas non joués (scriptedSkip avec le modèle factice) : ils ne comptent pas dans les totaux ci-dessus. */
  skipped: Array<{ id: string; reason: string }>;
  usage: { inputTokens: number; outputTokens: number; costMicroUsd: number };
}
