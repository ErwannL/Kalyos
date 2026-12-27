/**
 * Où lire la vraie version de chaque jeu. Les jeux se mettent à jour sans passer par Kalyos : leur dépôt GitHub public est la seule
 * source commune, et une fusion y est en ligne en quelques minutes. `games.updated_at` n'est PAS cette date : elle change dès que la
 * carte du jeu change (texte, adresse, ordre).
 *
 * Nouveau jeu : une entrée ici (vérifié par game-updates.test.ts). Une entrée sans jeu publié du même slug n'est jamais montrée.
 * Les releases reçues par le webhook (table `releases`) sont lues aussi par l'assistant : la plus récente des deux gagne.
 */

export interface VersionTitle {
  version: string;
  title: string;
}

export interface VersionFileSource {
  kind: "version-file";
  /** `owner/name`, public. */
  repo: string;
  /** Branche en ligne, si ce n'est pas la branche par défaut du dépôt. */
  branch?: string;
  /** Fichier qui porte le numéro de version : JSON avec un champ `version`, ou le numéro seul. */
  path: string;
  /**
   * Titre d'une version tiré de la première ligne d'un message de commit, groupes nommés `version` et `title`. À ne donner que si le
   * dépôt écrit ces lignes pour les joueurs : elles sont montrées telles quelles. Sans correspondance, rien n'est montré.
   */
  commitTitle?: RegExp;
  /** Fichier de notes de version écrit pour les joueurs (Markdown), voir `parseReleaseNotes`. */
  notesPath?: string;
}

/** Projet sans numéro de version utile : seule la date du dernier changement dans ces dossiers compte. */
export interface FoldersSource {
  kind: "folders";
  repo: string;
  paths: readonly string[];
}

/** Jeu publié par des releases GitHub : versions, dates et notes viennent d'elles (préversions ignorées). */
export interface ReleasesSource {
  kind: "releases";
  repo: string;
}

export type UpdateSource = VersionFileSource | FoldersSource | ReleasesSource;

export const UPDATE_SOURCES: Readonly<Record<string, UpdateSource>> = {
  ascendrya: { kind: "version-file", repo: "ErwannL/idleproject", path: "package.json", notesPath: "docs/RELEASE_NOTES.md" },
  // L'extension garde le numéro 0.1.0 depuis le début : il n'apprend rien au visiteur.
  lumiraw: { kind: "folders", repo: "ErwannL/Manga", paths: ["apps", "packages"] },
  ghostline: {
    kind: "version-file",
    repo: "ErwannL/Kalyos",
    // La branche par défaut du dépôt sur GitHub est une ancienne branche de travail.
    branch: "main",
    path: "jeux/ghostline/package.json",
    commitTitle: /(?:version|Ghostline) (?<version>\d+(?:\.\d+)+), (?<title>.+?)(?: \(#\d+\))?$/,
  },
  "deep-sweep": {
    kind: "version-file",
    repo: "ErwannL/Deep-Sweep",
    path: "site/VERSION",
    commitTitle: /^Deep Sweep (?<version>\d+(?:\.\d+)+) : (?<title>.+)$/,
  },
  octorail: { kind: "version-file", repo: "ErwannL/OCTORAIL", path: "release/version.json" },
  "tuer-hier": { kind: "version-file", repo: "ErwannL/tuer-hier", path: "package.json" },
  nordlys: { kind: "releases", repo: "Axolot691/nordlys-jeu" },
};
