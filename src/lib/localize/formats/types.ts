/** Entrée extraite d'un fichier de textes Unreal. `position` identifie l'enregistrement dans le fichier d'origine. */
export interface ParsedEntry {
  position: number;
  key: string;
  /** Commentaires extraits (PO `#.`), pour le traducteur. */
  context: string | null;
  source: string;
  /** Traduction déjà présente dans le fichier ("" si aucune). */
  target: string;
}

export class FormatError extends Error {}

/** Cible à écrire à l'export : `key` sert de garde-fou (la position doit toujours désigner la même clé). */
export interface ExportTarget {
  position: number;
  key: string;
  target: string;
}

export const BOM = "﻿";
