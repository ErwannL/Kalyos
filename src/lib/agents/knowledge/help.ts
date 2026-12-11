/**
 * Entrées d'aide intégrées (FR et EN) sur le fonctionnement du site. Chaque phrase a été vérifiée dans le code des pages
 * (src/app/compte, src/app/abonnement, src/app/presse, src/lib/players, src/lib/subscriptions, src/lib/agents/core) ;
 * une entrée ne promet rien qui n'existe pas. Si une page change, l'entrée correspondante doit changer avec elle.
 *
 * `keywords` : mots d'usage courants (synonymes, formulations de visiteurs) indexés avec le titre mais jamais affichés.
 */
import type { Lang } from "@/i18n/config";

export interface HelpEntry {
  id: string;
  lang: Lang;
  title: string;
  /** Chemin interne de la page où se fait l'action, sans préfixe de langue. */
  url: string | null;
  keywords: string;
  /** Page du site qui complète l'entrée (chemin interne) : proposée juste après elle quand elle répond aussi. */
  see?: string;
  text: string;
}

export interface HelpParams {
  /** Durée de conservation des conversations (`retentionDays()` du socle). */
  retentionDays: number;
}

export function helpEntries({ retentionDays }: HelpParams): HelpEntry[] {
  const days = retentionDays;
  return [
    // ----------------------------------------------------------------------------------------------- FR
    {
      id: "account-create",
      lang: "fr",
      title: "Créer un compte joueur",
      url: "/compte/inscription",
      keywords: "inscription inscrire creer ouvrir compte joueur kalyos pseudo mot de passe s'inscrire register",
      text:
        "Pour créer un compte, ouvrez la page /compte/inscription. Il faut une adresse e-mail, un pseudo (3 à 20 caractères : lettres, chiffres, _ ou -), " +
        "un mot de passe d'au moins 12 caractères, et cocher la case qui confirme que vous avez lu la politique de confidentialité. " +
        "Un seul compte Kalyos sert pour tous les jeux du studio, dont Ascendrya : vous vous connectez avec votre e-mail ou votre pseudo.",
    },
    {
      id: "account-login",
      lang: "fr",
      title: "Se connecter ou se déconnecter",
      url: "/compte/connexion",
      keywords: "connexion connecter identifier login mot de passe pseudo e-mail deconnecter deconnexion quitter",
      text:
        "Pour vous connecter, ouvrez la page /compte/connexion et saisissez votre adresse e-mail ou votre pseudo, puis votre mot de passe. " +
        "Une fois connecté(e), la page /compte (Mon compte) affiche votre profil, vos jeux liés, vos abonnements et vos données. " +
        "Le bouton « Se déconnecter » se trouve sur la page /compte.",
    },
    {
      id: "account-linked-games",
      lang: "fr",
      title: "Jeux liés au compte",
      url: "/compte",
      keywords: "jeux lies lier compte unique ascendrya sso connexion depuis un jeu",
      text:
        "Le compte Kalyos est unique : pour lier un jeu du studio à votre compte, connectez-vous depuis ce jeu avec les mêmes identifiants (pseudo ou e-mail, et mot de passe). " +
        "Les jeux liés apparaissent ensuite dans la section « Jeux liés » de la page /compte.",
    },
    {
      id: "account-export",
      lang: "fr",
      see: "/confidentialite",
      title: "Exporter mes données personnelles",
      url: "/compte",
      keywords: "export exporter telecharger donnees personnelles rgpd copie acces portabilite json",
      text:
        "Pour récupérer vos données, connectez-vous puis ouvrez la page /compte : dans la section « Mes données », le lien « Exporter mes données (JSON) » télécharge un fichier. " +
        "Il contient votre profil, vos jeux liés, vos sauvegardes cloud, vos succès, vos scores, vos abonnements créés depuis le compte " +
        "et vos conversations avec l'assistant. Il ne contient ni votre mot de passe ni la valeur de vos jetons.",
    },
    {
      id: "account-delete",
      lang: "fr",
      see: "/confidentialite",
      title: "Supprimer mon compte",
      url: "/compte",
      keywords: "supprimer suppression effacer compte supprimer mes donnees droit a l'effacement rgpd fermer resilier delete",
      text:
        "Pour supprimer votre compte, connectez-vous puis ouvrez la page /compte : la section « Supprimer mon compte » demande votre mot de passe pour confirmer. " +
        "L'action est irréversible : votre profil, vos sessions, vos jetons de jeu, vos abonnements newsletter et vos données dans les jeux du studio liés au compte (dont Ascendrya) sont supprimés immédiatement. " +
        "Vos conversations avec l'assistant sont supprimées avec le compte. Si un jeu ne peut pas supprimer ses données sur le moment, rien n'est supprimé et vous pouvez réessayer. " +
        "Je ne peux pas supprimer un compte à votre place : la suppression se fait sur la page /compte. Les détails figurent dans la politique de confidentialité (/confidentialite).",
    },
    {
      id: "newsletter-subscribe",
      lang: "fr",
      see: "/confidentialite",
      title: "S'abonner à la newsletter ou se préinscrire à un jeu",
      url: "/",
      keywords: "abonner abonnement newsletter inscrire preinscription preinscrire jeu en projet actualites e-mail confirmation",
      text:
        "La newsletter du studio : le formulaire se trouve sur la page d'accueil (section newsletter) ; il demande une adresse e-mail et une case de consentement, jamais pré-cochée. " +
        "Un e-mail de confirmation est ensuite envoyé : cliquez sur le lien qu'il contient (valable 7 jours) puis sur le bouton de confirmation, sinon l'adresse est supprimée. " +
        "Si vous avez un compte, la page /compte propose aussi de s'abonner à la newsletter et de se préinscrire aux jeux publiés au statut « en projet » : la même confirmation par e-mail est demandée. " +
        "Environ un message par mois au plus.",
    },
    {
      id: "newsletter-unsubscribe",
      lang: "fr",
      see: "/confidentialite",
      title: "Se désabonner de la newsletter ou d'une préinscription",
      url: "/compte",
      keywords: "desabonner desabonnement desinscrire desinscription newsletter preinscription stop annuler arreter e-mails lien",
      text:
        "Chaque e-mail du studio contient un lien de désinscription : il ouvre une page avec un bouton qui supprime définitivement votre adresse. " +
        "Si vous vous êtes abonné(e) depuis votre compte, vous pouvez aussi cliquer sur « Me désabonner » dans la section « Newsletter et préinscriptions » de la page /compte. " +
        "Un abonnement fait depuis le formulaire du site se gère avec le lien de désinscription de ses e-mails. Je ne peux pas vous désabonner moi-même.",
    },
    {
      id: "cloud-saves",
      lang: "fr",
      title: "Sauvegardes cloud",
      url: "/compte",
      keywords: "sauvegarde sauvegardes cloud progression emplacement slot sync synchroniser partie",
      text:
        "Les sauvegardes cloud sont écrites par les jeux du studio, pas depuis le site : chaque jeu enregistre votre progression sur votre compte Kalyos, dans l'un des 10 emplacements prévus par jeu (1 Mo au plus chacun). " +
        "Le site n'affiche pas leur contenu. Si vous êtes connecté(e), je peux lister vos sauvegardes (jeu, emplacement, version, date, taille), sans leur contenu. " +
        "Elles figurent dans l'export de vos données (page /compte) et sont supprimées avec votre compte.",
    },
    {
      id: "assistant-about",
      lang: "fr",
      title: "Ce que fait l'assistant",
      url: null,
      keywords: "assistant ia intelligence artificielle chatbot robot bot que sais-tu aide fonctionnement agent",
      text:
        "L'assistant répond aux questions sur le studio, ses jeux, leurs versions, le compte joueur et le site, à partir des informations publiques du site. " +
        "Connecté(e), vous pouvez aussi lui demander vos préinscriptions et vos sauvegardes cloud. " +
        "Il est en lecture seule : il n'inscrit, ne désinscrit, ne supprime et ne modifie rien. Il n'a accès à aucune information sur d'autres personnes ni à aucun contenu non publié.",
    },
    {
      id: "assistant-conversations",
      lang: "fr",
      see: "/confidentialite",
      title: "Conservation des conversations avec l'assistant",
      url: "/confidentialite",
      keywords: "conversation conversations historique messages conserver conservation conserve conservees gardez garde garder duree supprimer effacer donnees assistant ia anthropic claude vie privee",
      text:
        `Vos conversations avec l'assistant sont conservées ${days} jours, puis supprimées automatiquement. ` +
        "Vous pouvez supprimer la conversation en cours depuis le panneau de l'assistant. " +
        "Vos messages sont traités par un modèle d'IA (Claude, d'Anthropic) pour produire les réponses. " +
        "Si vous avez un compte, vos conversations figurent dans l'export de vos données et sont supprimées avec votre compte. " +
        "Merci de ne pas y écrire de données sensibles.",
    },
    {
      id: "contact",
      lang: "fr",
      title: "Contacter le studio",
      url: "/presse",
      keywords: "contact contacter ecrire joindre mail e-mail adresse presse equipe studio message",
      text:
        "Le contact du studio est publié sur la page Presse (/presse), section « Contact presse », et les mentions légales (/mentions-legales) peuvent aussi donner les coordonnées de l'éditeur. " +
        "Tant que le studio n'y a pas renseigné de contact, ces pages indiquent « À compléter » : je ne peux alors pas vous donner d'adresse.",
    },
    {
      id: "site-languages",
      lang: "fr",
      title: "Langues du site",
      url: "/",
      keywords: "langue langues francais anglais english traduction traduit",
      text:
        "Le site existe en français et en anglais (l'anglais se trouve sous /en). Les contenus saisis par le studio (pages, présentation des jeux, notes de version) sont en français seulement, " +
        "et les textes juridiques (mentions légales, confidentialité, CGU, CGV) sont disponibles en français uniquement.",
    },

    // ----------------------------------------------------------------------------------------------- EN
    {
      id: "account-create",
      lang: "en",
      title: "Create a player account",
      url: "/compte/inscription",
      keywords: "sign up signup register create account player username password join",
      text:
        "To create an account, open the page /compte/inscription. You need an e-mail address, a username (3 to 20 characters: letters, digits, _ or -), " +
        "a password of at least 12 characters, and you must tick the box confirming you have read the privacy policy. " +
        "One Kalyos account works for all the studio's games, including Ascendrya: you can log in with your e-mail or your username.",
    },
    {
      id: "account-login",
      lang: "en",
      title: "Log in or log out",
      url: "/compte/connexion",
      keywords: "login log in sign in signin logout log out sign out password username",
      text:
        "To log in, open the page /compte/connexion and enter your e-mail address or username, then your password. " +
        "Once logged in, the page /compte (My account) shows your profile, linked games, subscriptions and data. " +
        "The \"Log out\" button is on the /compte page.",
    },
    {
      id: "account-linked-games",
      lang: "en",
      title: "Games linked to your account",
      url: "/compte",
      keywords: "linked games link account single sign on ascendrya login from a game",
      text:
        "The Kalyos account is unique: to link a studio game to your account, log in from that game with the same credentials (username or e-mail, and password). " +
        "Linked games then appear in the \"Linked games\" section of the /compte page.",
    },
    {
      id: "account-export",
      lang: "en",
      see: "/confidentialite",
      title: "Export my personal data",
      url: "/compte",
      keywords: "export download my data personal data gdpr copy portability access json",
      text:
        "To get your data, log in and open the /compte page: in the \"My data\" section, the \"Export my data (JSON)\" link downloads a file. " +
        "It contains your profile, linked games, cloud saves, achievements, scores, the subscriptions created from your account " +
        "and your conversations with the assistant. It contains neither your password nor the value of your tokens.",
    },
    {
      id: "account-delete",
      lang: "en",
      see: "/confidentialite",
      title: "Delete my account",
      url: "/compte",
      keywords: "delete deletion remove erase account delete my data right to erasure gdpr close cancel",
      text:
        "To delete your account, log in and open the /compte page: the \"Delete my account\" section asks for your password to confirm. " +
        "This cannot be undone: your profile, sessions, game tokens, newsletter subscriptions and your data in the studio games linked to the account (including Ascendrya) are deleted immediately. " +
        "Your conversations with the assistant are deleted with the account. If a game cannot delete its data at that moment, nothing is deleted and you can try again. " +
        "I cannot delete an account for you: deletion is done on the /compte page. Details are in the privacy policy (/confidentialite, French only).",
    },
    {
      id: "newsletter-subscribe",
      lang: "en",
      see: "/confidentialite",
      title: "Subscribe to the newsletter or pre-register for a game",
      url: "/",
      keywords: "subscribe subscription newsletter pre-register preregister preregistration sign up game upcoming news e-mail confirmation",
      text:
        "Studio newsletter: the form is on the home page (newsletter section); it asks for an e-mail address and a consent box that is never pre-ticked. " +
        "A confirmation e-mail is then sent: click the link it contains (valid for 7 days) and then the confirmation button, otherwise the address is deleted. " +
        "If you have an account, the /compte page also lets you subscribe to the newsletter and pre-register for published games with the \"in project\" status: the same e-mail confirmation is required. " +
        "About one message a month at most.",
    },
    {
      id: "newsletter-unsubscribe",
      lang: "en",
      see: "/confidentialite",
      title: "Unsubscribe from the newsletter or a pre-registration",
      url: "/compte",
      keywords: "unsubscribe unsubscription opt out stop cancel newsletter pre-registration e-mails link",
      text:
        "Every studio e-mail contains an unsubscribe link: it opens a page with a button that permanently deletes your address. " +
        "If you subscribed from your account, you can also click \"Unsubscribe\" in the \"Newsletter and pre-registrations\" section of the /compte page. " +
        "A subscription made through the site's form is managed with the unsubscribe link in its e-mails. I cannot unsubscribe you myself.",
    },
    {
      id: "cloud-saves",
      lang: "en",
      title: "Cloud saves",
      url: "/compte",
      keywords: "cloud save saves progress slot sync synchronize game save",
      text:
        "Cloud saves are written by the studio's games, not from the website: each game stores your progress on your Kalyos account, in one of the 10 slots available per game (1 MB at most each). " +
        "The website does not show their content. If you are logged in, I can list your saves (game, slot, version, date, size), without their content. " +
        "They are part of your data export (/compte page) and are deleted with your account.",
    },
    {
      id: "assistant-about",
      lang: "en",
      title: "What the assistant does",
      url: null,
      keywords: "assistant ai artificial intelligence chatbot bot what can you do help agent",
      text:
        "The assistant answers questions about the studio, its games, their versions, the player account and the website, using the site's public information. " +
        "When you are logged in, you can also ask about your pre-registrations and cloud saves. " +
        "It is read-only: it does not subscribe, unsubscribe, delete or change anything. It has no access to information about other people or to unpublished content.",
    },
    {
      id: "assistant-conversations",
      lang: "en",
      see: "/confidentialite",
      title: "How long conversations with the assistant are kept",
      url: "/confidentialite",
      keywords: "conversation conversations chat chats history messages kept keep retention delete erase assistant ai anthropic claude privacy",
      text:
        `Your conversations with the assistant are kept for ${days} days, then deleted automatically. ` +
        "You can delete the current conversation from the assistant panel. " +
        "Your messages are processed by an AI model (Claude, by Anthropic) to produce the answers. " +
        "If you have an account, your conversations are part of your data export and are deleted with your account. " +
        "Please do not write sensitive data in it.",
    },
    {
      id: "contact",
      lang: "en",
      title: "Contact the studio",
      url: "/presse",
      keywords: "contact reach write mail e-mail address press team studio message",
      text:
        "The studio's contact is published on the Press page (/presse), \"Press contact\" section, and the legal notice (/mentions-legales) may also give the publisher's details. " +
        "As long as the studio has not filled in a contact there, those pages say \"À compléter\" (to be completed): I cannot give you an address in that case.",
    },
    {
      id: "site-languages",
      lang: "en",
      title: "Website languages",
      url: "/",
      keywords: "language languages french english translation translated",
      text:
        "The website exists in French and English (English is under /en). Content written by the studio (pages, game presentations, release notes) is in French only, " +
        "and legal texts (legal notice, privacy policy, terms) are available in French only.",
    },
  ];
}
