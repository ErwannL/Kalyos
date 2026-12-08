/** Textes initiaux des pages, utilisés uniquement par le seed (ensuite édités depuis l'admin). */
import { STUDIO_TEXTE } from "./games";

export type SeedPage = {
  slug: string;
  title: string;
  body: string;
  /** Anciens textes du seed : une page dont le corps est encore exactement l'un d'eux (jamais éditée) est mise à jour. */
  previousBodies?: string[];
};

const CONFIDENTIALITE_V0 = `Texte provisoire, à compléter.

Ce site ne collecte actuellement aucune donnée personnelle. La politique complète (finalités, durées, droits RGPD) sera rédigée avant l'ouverture de comptes ou de formulaires.`;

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
    previousBodies: [CONFIDENTIALITE_V0],
    body: `*Texte à faire relire avant mise en production (complétez notamment l'adresse de contact).*

Le studio Kalyos (Erwann, Ti Pierre et Akan) est responsable du traitement des données décrites ci-dessous.

## Newsletter et préinscriptions

- **Données collectées** : votre adresse e-mail, la liste choisie (newsletter du studio ou préinscription à un jeu), la date et la version du texte de votre consentement. Aucune autre donnée n'est demandée, et nous ne conservons pas votre adresse IP.
- **Finalité** : vous envoyer des informations sur le studio ou sur le jeu auquel vous vous êtes préinscrit(e) (annonces, ouverture des tests, sorties), environ un message par mois au plus.
- **Base légale** : votre consentement, donné en cochant la case du formulaire puis en confirmant votre adresse par e-mail (double confirmation).
- **Durée de conservation** : tant que vous ne vous désinscrivez pas. Une adresse non confirmée dans les 7 jours est supprimée automatiquement.
- **Destinataires** : les membres du studio habilités. Les e-mails sont envoyés par notre prestataire technique d'envoi, qui agit sur nos instructions.
- **Désinscription** : à tout moment, en un clic, grâce au lien présent dans chaque e-mail. Votre adresse est alors supprimée (pas simplement désactivée).

## Compte joueur

Si vous créez un compte joueur, nous traitons votre e-mail, votre pseudo, un mot de passe haché (jamais en clair) et la progression de vos parties (sauvegardes, succès, scores) pour faire fonctionner vos jeux. La base légale est votre consentement et l'exécution du service demandé. Vous pouvez exporter vos données et supprimer votre compte depuis la page « Mon compte ».

## Rapports de crash

Si un jeu envoie un rapport de crash, il contient des informations techniques (version du jeu, système, trace d'erreur) pour corriger les bugs (intérêt légitime). Il n'est pas utilisé pour vous identifier.

## Vos droits

Vous disposez des droits d'accès, de rectification, d'effacement, d'opposition, de limitation et de portabilité, ainsi que du droit de retirer votre consentement à tout moment. Pour les exercer, écrivez-nous : **[adresse de contact à compléter]**. Vous pouvez aussi saisir la CNIL (www.cnil.fr) si vous estimez que vos droits ne sont pas respectés.`,
  },
];
