/**
 * Infos pratiques de chaque jeu : prix, où jouer, à combien, compte, installation. Utilisées par l'assistant du site (et par les
 * fiches des jeux). En français, comme les autres textes des jeux.
 *
 * Chaque phrase a été vérifiée sur la page du jeu ou dans son code (27 décembre 2026). Rien de prévu ou de supposé ici : ce qui
 * n'est pas annoncé publiquement ne s'écrit pas. Si un jeu change, son entrée change avec lui. Tout jeu dévoilé du catalogue doit
 * avoir la sienne (vérifié par game-facts.test.ts).
 */

/** Où l'on joue : dans le navigateur, avec un fichier à télécharger, ou les deux. Vide tant que le projet n'est pas accessible. */
export type PlayMode = "navigateur" | "telechargement";

export interface GameFacts {
  play: readonly PlayMode[];
  /** Vrai si l'on peut y jouer sans rien payer ; null tant que le prix n'est pas annoncé. */
  free: boolean | null;
  price: string;
  platforms: string;
  /** Null pour un projet qui n'est pas un jeu, ou dont le mode à plusieurs n'est pas annoncé. */
  players: { max: number; sameScreen: number; online: number; text: string } | null;
  account: string;
  /** Détails cherchés par les joueurs (installation, commandes, messages de Windows…). */
  sections: ReadonlyArray<{ title: string; text: string }>;
}

const WINDOWS_WARNING =
  "Si Windows affiche « Windows a protégé votre ordinateur », cliquez sur « Informations complémentaires », puis « Exécuter quand même ». " +
  "Ce message apparaît parce que le jeu n'est pas signé.";

export const GAME_FACTS: Readonly<Record<string, GameFacts>> = {
  ascendrya: {
    play: [],
    free: null,
    price: "Le prix n'est pas annoncé.",
    platforms: "Annoncé sur PC (Steam) et sur mobile. Pas encore sorti : les préinscriptions sont ouvertes sur la page du jeu.",
    players: null,
    account: "Il suffit d'une adresse e-mail pour se préinscrire.",
    sections: [
      {
        title: "Se préinscrire et inviter ses amis",
        text:
          "La préinscription se fait sur la page d'Ascendrya, avec une adresse e-mail. Chaque palier de préinscriptions atteint débloque une récompense " +
          "pour tous les préinscrits, donnée à la sortie. Inviter des amis avec son lien donne aussi des récompenses à la sortie.",
      },
    ],
  },
  lumiraw: {
    play: ["telechargement"],
    free: null,
    price: "L'extension se télécharge gratuitement, mais les traductions utilisent votre propre clé Anthropic, que vous payez directement à Anthropic.",
    platforms: "Extension pour Chrome, Brave, Edge et Opera, sur ordinateur.",
    players: null,
    account: "Un compte Lumiraw est nécessaire, à créer sur le site de Lumiraw.",
    sections: [
      {
        title: "Installer l'extension",
        text:
          "L'extension se télécharge sur le site de Lumiraw (un fichier zip), sans passer par le Chrome Web Store. Le site montre chaque étape en images : " +
          "décompresser le zip, activer le mode développeur du navigateur, charger l'extension, se connecter, puis coller sa clé Anthropic. " +
          "Pour la mettre à jour, on télécharge de nouveau le zip.",
      },
      {
        title: "Langues",
        text: "Lumiraw lit le japonais, le coréen, le chinois et l'anglais. Le français et l'anglais sont les langues de traduction les mieux testées ; les autres sont en bêta.",
      },
    ],
  },
  ghostline: {
    play: ["navigateur"],
    free: true,
    price: "Gratuit.",
    platforms: "Dans le navigateur, sans rien installer : ordinateur, tablette ou téléphone (commandes au doigt). Clavier et manettes acceptés.",
    players: {
      max: 8,
      sameScreen: 4,
      online: 8,
      text: "Seul contre des IA, jusqu'à 4 en écran partagé, ou de 2 à 8 en ligne, chacun sur son écran.",
    },
    account: "Pas de compte : un pseudo suffit.",
    sections: [
      {
        title: "Jouer en ligne entre amis",
        text:
          "Un joueur crée un salon et donne son code à 5 lettres, ou le lien du salon, à ses amis. De 2 à 8 pilotes courent ensemble. " +
          "L'hôte choisit le mode : course, élimination, chat et souris ou relais en équipe.",
      },
      {
        title: "Pseudo et changement d'appareil",
        text: "Le jeu donne un code à 8 caractères avec votre pseudo : gardez-le, il permet de reprendre ce pseudo et ses temps sur un autre appareil.",
      },
    ],
  },
  "deep-sweep": {
    play: ["navigateur", "telechargement"],
    free: true,
    price: "Gratuit.",
    platforms:
      "Dans le navigateur (Chrome, Edge, Firefox ou Safari), sur ordinateur ou téléphone, ou à télécharger pour Windows 10 et 11. Pour Mac et Linux, un zip s'ouvre dans le navigateur, même sans Internet.",
    players: { max: 4, sameScreen: 4, online: 0, text: "Seul ou jusqu'à 4 sur le même écran. Pas de jeu en ligne." },
    account: "Pas de compte ni d'inscription.",
    sections: [
      {
        title: "Installer le jeu",
        text:
          "Rien à installer pour jouer dans le navigateur. Sous Windows 10 ou 11, ouvrez le fichier téléchargé : le jeu s'installe, démarre en plein écran (F11 pour en sortir) et se met à jour tout seul. " +
          `${WINDOWS_WARNING} Sur Mac et Linux, sortez « Deep Sweep.html » du zip et double-cliquez dessus.`,
      },
      {
        title: "Commandes",
        text:
          "Clavier 1 : ZQSD pour nager, F pour attraper, G pour agir. Clavier 2 : flèches, Entrée, Maj droite. Manette : stick, A, X ou B. " +
          "Sur téléphone, les commandes sont à l'écran.",
      },
      {
        title: "Progression",
        text: "La progression est gardée sur votre appareil. Celle du jeu Windows est à part de celle du navigateur.",
      },
    ],
  },
  octorail: {
    play: ["telechargement"],
    free: true,
    price: "Gratuit.",
    platforms: "Windows 64 bits seulement. Pas de version Mac, Linux ou téléphone.",
    players: { max: 8, sameScreen: 0, online: 8, text: "Seul ou jusqu'à 8, chacun sur son PC." },
    account: "Pas de compte.",
    sections: [
      {
        title: "Télécharger et lancer le jeu",
        text:
          `Téléchargez OCTORAIL.exe (environ 100 Mo) sur la page du jeu, rangez-le où vous voulez et double-cliquez dessus : il n'y a rien à installer. ${WINDOWS_WARNING} ` +
          "La page donne l'empreinte SHA-256 du fichier, pour vérifier qu'il est bien l'original. Le jeu se met à jour au lancement.",
      },
      {
        title: "Jouer à plusieurs",
        text:
          "L'hôte choisit « Créer un salon » et donne son adresse à ses amis, qui choisissent « Rejoindre un ami » et tapent cette adresse. " +
          "À distance, tous les joueurs doivent être sur le même réseau Hamachi : la page du jeu a un guide complet.",
      },
    ],
  },
  "tuer-hier": {
    play: ["navigateur"],
    free: true,
    price: "Gratuit.",
    platforms: "Dans le navigateur, sur ordinateur seulement, au clavier et à la souris ou à la manette. Pas jouable sur téléphone ni tablette.",
    players: { max: 8, sameScreen: 0, online: 8, text: "Seul ou jusqu'à 8 en ligne dans un salon." },
    account: "Pas de compte.",
    sections: [
      {
        title: "Jouer en ligne entre amis",
        text: "Un joueur ouvre un salon et reçoit un code de quatre lettres à donner à ses amis, qui l'entrent pour le rejoindre.",
      },
      {
        title: "Le jeu est lent",
        text:
          "Le jeu a besoin de la carte graphique. S'il annonce que le navigateur ne l'utilise pas, fermez toutes les fenêtres du navigateur, rouvrez-le, " +
          "et activez l'accélération matérielle dans ses réglages si cela continue.",
      },
    ],
  },
};
