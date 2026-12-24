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

const CONFIDENTIALITE_V1 = `*Texte à faire relire avant mise en production (complétez notamment l'adresse de contact).*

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

Vous disposez des droits d'accès, de rectification, d'effacement, d'opposition, de limitation et de portabilité, ainsi que du droit de retirer votre consentement à tout moment. Pour les exercer, écrivez-nous : **[adresse de contact à compléter]**. Vous pouvez aussi saisir la CNIL (www.cnil.fr) si vous estimez que vos droits ne sont pas respectés.`;

const CONFIDENTIALITE_V2 = `*Texte à faire relire avant mise en production (complétez notamment l'adresse de contact).*

Le responsable du traitement des données décrites ci-dessous est Erwann Laplante, éditeur du site, pour le studio Kalyos (Erwann, Ti Pierre et Akan).

## Newsletter et préinscriptions

- **Données collectées** : votre adresse e-mail, la liste choisie (newsletter du studio ou préinscription à un jeu), la date et la version du texte de votre consentement. Aucune autre donnée n'est demandée, et nous ne conservons pas votre adresse IP.
- **Finalité** : vous envoyer des informations sur le studio ou sur le jeu auquel vous vous êtes préinscrit(e) (annonces, ouverture des tests, sorties), environ un message par mois au plus.
- **Base légale** : votre consentement, donné en cochant la case du formulaire puis en confirmant votre adresse par e-mail (double confirmation).
- **Durée de conservation** : tant que vous ne vous désinscrivez pas. Une adresse non confirmée dans les 7 jours est supprimée automatiquement.
- **Destinataires** : les membres du studio habilités. Les e-mails sont envoyés depuis le serveur de messagerie du studio, sans fournisseur tiers d'envoi.
- **Désinscription** : à tout moment, en un clic, grâce au lien présent dans chaque e-mail. Votre adresse est alors supprimée (pas simplement désactivée).

## Compte joueur

Si vous créez un compte joueur, nous traitons votre e-mail, votre pseudo, un mot de passe haché (jamais en clair) et la progression de vos parties (sauvegardes, succès, scores) pour faire fonctionner vos jeux. La base légale est votre consentement et l'exécution du service demandé. Vous pouvez exporter vos données et supprimer votre compte depuis la page « Mon compte ».

## Rapports de crash

Si un jeu envoie un rapport de crash, il contient des informations techniques (version du jeu, système, trace d'erreur) pour corriger les bugs (intérêt légitime). Il n'est pas utilisé pour vous identifier.

## Vos droits

Vous disposez des droits d'accès, de rectification, d'effacement, d'opposition, de limitation et de portabilité, ainsi que du droit de retirer votre consentement à tout moment. Pour les exercer, écrivez-nous : **[adresse de contact à compléter]**. Vous pouvez aussi saisir la CNIL (www.cnil.fr) si vous estimez que vos droits ne sont pas respectés.`;

const MENTIONS_V0 = `Texte provisoire, à compléter.

Éditeur : studio Kalyos (Erwann, Ti Pierre et Akan). Hébergeur, directeur de la publication et coordonnées : à compléter.`;

const CONFIDENTIALITE_V3 = `*Texte à faire relire avant mise en production (complétez notamment l'adresse de contact).*

Le responsable du traitement des données décrites ci-dessous est Erwann Laplante, éditeur du site, pour le studio Kalyos (Erwann, Ti Pierre et Akan).

## Newsletter et préinscriptions

- **Données collectées** : votre adresse e-mail, la liste choisie (newsletter du studio ou préinscription à un jeu), la date et la version du texte de votre consentement. Aucune autre donnée n'est demandée, et nous ne conservons pas votre adresse IP.
- **Finalité** : vous envoyer des informations sur le studio ou sur le jeu auquel vous vous êtes préinscrit(e) (annonces, ouverture des tests, sorties), environ un message par mois au plus.
- **Base légale** : votre consentement, donné en cochant la case du formulaire puis en confirmant votre adresse par e-mail (double confirmation).
- **Durée de conservation** : tant que vous ne vous désinscrivez pas. Une adresse non confirmée dans les 7 jours est supprimée automatiquement.
- **Destinataires** : les membres du studio habilités. Les e-mails sont envoyés depuis le serveur de messagerie du studio, sans fournisseur tiers d'envoi.
- **Désinscription** : à tout moment, en un clic, grâce au lien présent dans chaque e-mail, ou depuis la page « Mon compte » si vous avez un compte joueur. Votre adresse est alors supprimée (pas simplement désactivée).
- **Lien avec le compte joueur** : si vous avez un compte, la page « Mon compte » affiche et gère les abonnements demandés depuis ce compte (ils portent l'identifiant de votre compte ; aucune autre donnée n'est collectée). Un abonnement demandé depuis le compte reste soumis à la case de consentement et à la confirmation par e-mail, car l'adresse du compte n'est pas vérifiée. Un abonnement fait ailleurs (formulaire du site) n'est pas rattaché au compte : il se gère avec le lien de désinscription de ses e-mails. Les abonnements du compte figurent dans l'export de vos données et sont supprimés avec votre compte.

## Compte joueur

Si vous créez un compte joueur, nous traitons votre e-mail, votre pseudo, un mot de passe haché (jamais en clair) et la progression de vos parties (sauvegardes, succès, scores) pour faire fonctionner vos jeux. La base légale est votre consentement et l'exécution du service demandé. Vous pouvez exporter vos données (y compris vos abonnements newsletter) et supprimer votre compte, ce qui supprime aussi ces abonnements, depuis la page « Mon compte ».

## Rapports de crash

Si un jeu envoie un rapport de crash, il contient des informations techniques (version du jeu, système, trace d'erreur) pour corriger les bugs (intérêt légitime). Il n'est pas utilisé pour vous identifier.

## Vos droits

Vous disposez des droits d'accès, de rectification, d'effacement, d'opposition, de limitation et de portabilité, ainsi que du droit de retirer votre consentement à tout moment. Pour les exercer, écrivez-nous : **[adresse de contact à compléter]**. Vous pouvez aussi saisir la CNIL (www.cnil.fr) si vous estimez que vos droits ne sont pas respectés.`;

/*
 * Textes du seed avant le passage de « Ti Pierre » à « Pierre » (décembre 2026). Ils doivent rester identiques, au
 * caractère près, à ce qui a été inséré en base : une page encore égale à l'un d'eux (jamais éditée) est mise à jour par
 * le seed. Ne pas les corriger.
 */
const STUDIO_V0 = `Kalyos est un studio indépendant de jeux vidéo formé par Erwann, Ti Pierre et Akan. Nous construisons des jeux et l'écosystème qui les entoure : un site, une plateforme pour les joueurs et des outils maison.

## L'équipe

- Erwann
- Ti Pierre
- Akan

[Voir nos jeux](/jeux)`;

const MENTIONS_V1 = `Texte provisoire, à compléter.

- **Éditeur et directeur de la publication** : Erwann Laplante (studio Kalyos : Erwann, Ti Pierre et Akan).
- **Adresse** : À compléter.
- **Contact** : À compléter.
- **Hébergeur** : À compléter.`;

const CONFIDENTIALITE_V4 = `*Texte à faire relire avant mise en production (complétez notamment l'adresse de contact).*

Le responsable du traitement des données décrites ci-dessous est Erwann Laplante, éditeur du site, pour le studio Kalyos (Erwann, Ti Pierre et Akan).

## Newsletter et préinscriptions

- **Données collectées** : votre adresse e-mail, la liste choisie (newsletter du studio ou préinscription à un jeu), la date et la version du texte de votre consentement. Aucune autre donnée n'est demandée, et nous ne conservons pas votre adresse IP.
- **Finalité** : vous envoyer des informations sur le studio ou sur le jeu auquel vous vous êtes préinscrit(e) (annonces, ouverture des tests, sorties), environ un message par mois au plus.
- **Base légale** : votre consentement, donné en cochant la case du formulaire puis en confirmant votre adresse par e-mail (double confirmation).
- **Durée de conservation** : tant que vous ne vous désinscrivez pas. Une adresse non confirmée dans les 7 jours est supprimée automatiquement.
- **Destinataires** : les membres du studio habilités. Les e-mails sont envoyés depuis le serveur de messagerie du studio, sans fournisseur tiers d'envoi.
- **Désinscription** : à tout moment, en un clic, grâce au lien présent dans chaque e-mail, ou depuis la page « Mon compte » si vous avez un compte joueur. Votre adresse est alors supprimée (pas simplement désactivée).
- **Lien avec le compte joueur** : si vous avez un compte, la page « Mon compte » affiche et gère les abonnements demandés depuis ce compte (ils portent l'identifiant de votre compte ; aucune autre donnée n'est collectée). Un abonnement demandé depuis le compte reste soumis à la case de consentement et à la confirmation par e-mail, car l'adresse du compte n'est pas vérifiée. Un abonnement fait ailleurs (formulaire du site) n'est pas rattaché au compte : il se gère avec le lien de désinscription de ses e-mails. Les abonnements du compte figurent dans l'export de vos données et sont supprimés avec votre compte.

## Compte joueur

Si vous créez un compte joueur, nous traitons votre e-mail, votre pseudo, un mot de passe haché (jamais en clair) et la progression de vos parties (sauvegardes, succès, scores) pour faire fonctionner vos jeux. La base légale est votre consentement et l'exécution du service demandé. Vous pouvez exporter vos données (y compris vos abonnements newsletter) et supprimer votre compte, ce qui supprime aussi ces abonnements, depuis la page « Mon compte ».

## Rapports de crash

Si un jeu envoie un rapport de crash, il contient des informations techniques (version du jeu, système, trace d'erreur) pour corriger les bugs (intérêt légitime). Il n'est pas utilisé pour vous identifier. Les rapports de crash et leurs archives sont conservés 90 jours (durée réglable par le studio), puis supprimés automatiquement, archives comprises ; le studio peut aussi supprimer un groupe de rapports et ses archives à tout moment.

## Vos droits

Vous disposez des droits d'accès, de rectification, d'effacement, d'opposition, de limitation et de portabilité, ainsi que du droit de retirer votre consentement à tout moment. Pour les exercer, écrivez-nous : **[adresse de contact à compléter]**. Vous pouvez aussi saisir la CNIL (www.cnil.fr) si vous estimez que vos droits ne sont pas respectés.`;

/** Texte du seed avant le compte unique Kalyos ↔ jeux (11 décembre 2026). Ne pas le corriger : il doit rester égal à la base. */
const CONFIDENTIALITE_V5 = `*Texte à faire relire avant mise en production (complétez notamment l'adresse de contact).*

Le responsable du traitement des données décrites ci-dessous est Erwann Laplante, éditeur du site, pour le studio Kalyos (Erwann, Pierre et Akan).

## Newsletter et préinscriptions

- **Données collectées** : votre adresse e-mail, la liste choisie (newsletter du studio ou préinscription à un jeu), la date et la version du texte de votre consentement. Aucune autre donnée n'est demandée, et nous ne conservons pas votre adresse IP.
- **Finalité** : vous envoyer des informations sur le studio ou sur le jeu auquel vous vous êtes préinscrit(e) (annonces, ouverture des tests, sorties), environ un message par mois au plus.
- **Base légale** : votre consentement, donné en cochant la case du formulaire puis en confirmant votre adresse par e-mail (double confirmation).
- **Durée de conservation** : tant que vous ne vous désinscrivez pas. Une adresse non confirmée dans les 7 jours est supprimée automatiquement.
- **Destinataires** : les membres du studio habilités. Les e-mails sont envoyés depuis le serveur de messagerie du studio, sans fournisseur tiers d'envoi.
- **Désinscription** : à tout moment, en un clic, grâce au lien présent dans chaque e-mail, ou depuis la page « Mon compte » si vous avez un compte joueur. Votre adresse est alors supprimée (pas simplement désactivée).
- **Lien avec le compte joueur** : si vous avez un compte, la page « Mon compte » affiche et gère les abonnements demandés depuis ce compte (ils portent l'identifiant de votre compte ; aucune autre donnée n'est collectée). Un abonnement demandé depuis le compte reste soumis à la case de consentement et à la confirmation par e-mail, car l'adresse du compte n'est pas vérifiée. Un abonnement fait ailleurs (formulaire du site) n'est pas rattaché au compte : il se gère avec le lien de désinscription de ses e-mails. Les abonnements du compte figurent dans l'export de vos données et sont supprimés avec votre compte.

## Compte joueur

Si vous créez un compte joueur, nous traitons votre e-mail, votre pseudo, un mot de passe haché (jamais en clair) et la progression de vos parties (sauvegardes, succès, scores) pour faire fonctionner vos jeux. La base légale est votre consentement et l'exécution du service demandé. Vous pouvez exporter vos données (y compris vos abonnements newsletter) et supprimer votre compte, ce qui supprime aussi ces abonnements, depuis la page « Mon compte ».

## Rapports de crash

Si un jeu envoie un rapport de crash, il contient des informations techniques (version du jeu, système, trace d'erreur) pour corriger les bugs (intérêt légitime). Il n'est pas utilisé pour vous identifier. Les rapports de crash et leurs archives sont conservés 90 jours (durée réglable par le studio), puis supprimés automatiquement, archives comprises ; le studio peut aussi supprimer un groupe de rapports et ses archives à tout moment.

## Vos droits

Vous disposez des droits d'accès, de rectification, d'effacement, d'opposition, de limitation et de portabilité, ainsi que du droit de retirer votre consentement à tout moment. Pour les exercer, écrivez-nous : **[adresse de contact à compléter]**. Vous pouvez aussi saisir la CNIL (www.cnil.fr) si vous estimez que vos droits ne sont pas respectés.`;

/** Textes du seed avant le retrait de l'adresse de contact à compléter (24 décembre 2026). Ne pas les corriger : ils doivent rester égaux à la base. */
const MENTIONS_V2 = `Texte provisoire, à compléter.

- **Éditeur et directeur de la publication** : Erwann Laplante (studio Kalyos : Erwann, Pierre et Akan).
- **Adresse** : À compléter.
- **Contact** : À compléter.
- **Hébergeur** : À compléter.`;

const CONFIDENTIALITE_V6 = `*Texte à faire relire avant mise en production (complétez notamment l'adresse de contact).*

Le responsable du traitement des données décrites ci-dessous est Erwann Laplante, éditeur du site, pour le studio Kalyos (Erwann, Pierre et Akan).

## Newsletter et préinscriptions

- **Données collectées** : votre adresse e-mail, la liste choisie (newsletter du studio ou préinscription à un jeu), la date et la version du texte de votre consentement. Aucune autre donnée n'est demandée, et nous ne conservons pas votre adresse IP.
- **Finalité** : vous envoyer des informations sur le studio ou sur le jeu auquel vous vous êtes préinscrit(e) (annonces, ouverture des tests, sorties), environ un message par mois au plus.
- **Base légale** : votre consentement, donné en cochant la case du formulaire puis en confirmant votre adresse par e-mail (double confirmation).
- **Durée de conservation** : tant que vous ne vous désinscrivez pas. Une adresse non confirmée dans les 7 jours est supprimée automatiquement.
- **Destinataires** : les membres du studio habilités. Les e-mails sont envoyés depuis le serveur de messagerie du studio, sans fournisseur tiers d'envoi.
- **Désinscription** : à tout moment, en un clic, grâce au lien présent dans chaque e-mail, ou depuis la page « Mon compte » si vous avez un compte joueur. Votre adresse est alors supprimée (pas simplement désactivée).
- **Lien avec le compte joueur** : si vous avez un compte, la page « Mon compte » affiche et gère les abonnements demandés depuis ce compte (ils portent l'identifiant de votre compte ; aucune autre donnée n'est collectée). Un abonnement demandé depuis le compte reste soumis à la case de consentement et à la confirmation par e-mail, car l'adresse du compte n'est pas vérifiée. Un abonnement fait ailleurs (formulaire du site, ou préinscription à Ascendrya reprise par Kalyos) n'est pas rattaché au compte : il se gère avec le lien de désinscription de ses e-mails. Les abonnements du compte figurent dans l'export de vos données et sont supprimés avec votre compte.

## Compte joueur (un seul compte Kalyos pour tous les jeux)

Un seul compte Kalyos couvre tous les jeux du studio, dont Ascendrya : le même pseudo (ou votre e-mail) et le même mot de passe servent sur ce site et dans les jeux. Si vous créez un compte, ici ou depuis un jeu, nous traitons votre pseudo, votre e-mail si vous l'avez donné (un compte créé depuis un jeu n'en a pas), un mot de passe haché (jamais en clair), le lien entre votre compte Kalyos et votre compte dans chaque jeu, et la progression de vos parties (sauvegardes, succès, scores) pour faire fonctionner vos jeux. Les jeux du studio vérifient votre mot de passe auprès de Kalyos, de serveur à serveur. La base légale est votre consentement et l'exécution du service demandé.

Vous pouvez exporter vos données (y compris vos abonnements newsletter et les jeux liés) depuis la page « Mon compte ». Supprimer votre compte Kalyos depuis cette page supprime aussi vos abonnements et vos données de jeu dans les jeux du studio liés au compte (pour Ascendrya : votre compte de jeu, vos sauvegardes, vos amis et vos scores). Si un jeu ne peut pas supprimer ses données sur le moment, rien n'est supprimé et vous pouvez réessayer.

## Rapports de crash

Si un jeu envoie un rapport de crash, il contient des informations techniques (version du jeu, système, trace d'erreur) pour corriger les bugs (intérêt légitime). Il n'est pas utilisé pour vous identifier. Les rapports de crash et leurs archives sont conservés 90 jours (durée réglable par le studio), puis supprimés automatiquement, archives comprises ; le studio peut aussi supprimer un groupe de rapports et ses archives à tout moment.

## Vos droits

Vous disposez des droits d'accès, de rectification, d'effacement, d'opposition, de limitation et de portabilité, ainsi que du droit de retirer votre consentement à tout moment. Pour les exercer, écrivez-nous : **[adresse de contact à compléter]**. Vous pouvez aussi saisir la CNIL (www.cnil.fr) si vous estimez que vos droits ne sont pas respectés.`;

export const SEED_PAGES: SeedPage[] = [
  {
    slug: "studio",
    title: "Le studio",
    previousBodies: [STUDIO_V0],
    body: `${STUDIO_TEXTE}

## L'équipe

- Erwann
- Pierre
- Akan

[Découvrir nos jeux](/)`,
  },
  {
    slug: "mentions-legales",
    title: "Mentions légales",
    previousBodies: [MENTIONS_V0, MENTIONS_V1, MENTIONS_V2],
    body: `Texte provisoire, à compléter.

- **Éditeur et directeur de la publication** : Erwann Laplante (studio Kalyos : Erwann, Pierre et Akan).
- **Adresse** : À compléter.
- **Contact** : Pas encore d'adresse de contact.
- **Hébergeur** : À compléter.`,
  },
  {
    slug: "confidentialite",
    title: "Politique de confidentialité",
    previousBodies: [CONFIDENTIALITE_V0, CONFIDENTIALITE_V1, CONFIDENTIALITE_V2, CONFIDENTIALITE_V3, CONFIDENTIALITE_V4, CONFIDENTIALITE_V5, CONFIDENTIALITE_V6],
    body: `Le responsable du traitement des données décrites ci-dessous est Erwann Laplante, éditeur du site, pour le studio Kalyos (Erwann, Pierre et Akan).

## Newsletter et préinscriptions

- **Données collectées** : votre adresse e-mail, la liste choisie (newsletter du studio ou préinscription à un jeu), la date et la version du texte de votre consentement. Aucune autre donnée n'est demandée, et nous ne conservons pas votre adresse IP.
- **Finalité** : vous envoyer des informations sur le studio ou sur le jeu auquel vous vous êtes préinscrit(e) (annonces, ouverture des tests, sorties), environ un message par mois au plus.
- **Base légale** : votre consentement, donné en cochant la case du formulaire puis en confirmant votre adresse par e-mail (double confirmation).
- **Durée de conservation** : tant que vous ne vous désinscrivez pas. Une adresse non confirmée dans les 7 jours est supprimée automatiquement.
- **Destinataires** : les membres du studio habilités. Les e-mails sont envoyés depuis le serveur de messagerie du studio, sans fournisseur tiers d'envoi.
- **Désinscription** : à tout moment, en un clic, grâce au lien présent dans chaque e-mail, ou depuis la page « Mon compte » si vous avez un compte joueur. Votre adresse est alors supprimée (pas simplement désactivée).
- **Lien avec le compte joueur** : si vous avez un compte, la page « Mon compte » affiche et gère les abonnements demandés depuis ce compte (ils portent l'identifiant de votre compte ; aucune autre donnée n'est collectée). Un abonnement demandé depuis le compte reste soumis à la case de consentement et à la confirmation par e-mail, car l'adresse du compte n'est pas vérifiée. Un abonnement fait ailleurs (formulaire du site, ou préinscription à Ascendrya reprise par Kalyos) n'est pas rattaché au compte : il se gère avec le lien de désinscription de ses e-mails. Les abonnements du compte figurent dans l'export de vos données et sont supprimés avec votre compte.

## Compte joueur (un seul compte Kalyos pour tous les jeux)

Un seul compte Kalyos couvre tous les jeux du studio, dont Ascendrya : le même pseudo (ou votre e-mail) et le même mot de passe servent sur ce site et dans les jeux. Si vous créez un compte, ici ou depuis un jeu, nous traitons votre pseudo, votre e-mail si vous l'avez donné (un compte créé depuis un jeu n'en a pas), un mot de passe haché (jamais en clair), le lien entre votre compte Kalyos et votre compte dans chaque jeu, et la progression de vos parties (sauvegardes, succès, scores) pour faire fonctionner vos jeux. Les jeux du studio vérifient votre mot de passe auprès de Kalyos, de serveur à serveur. La base légale est votre consentement et l'exécution du service demandé.

Vous pouvez exporter vos données (y compris vos abonnements newsletter et les jeux liés) depuis la page « Mon compte ». Supprimer votre compte Kalyos depuis cette page supprime aussi vos abonnements et vos données de jeu dans les jeux du studio liés au compte (pour Ascendrya : votre compte de jeu, vos sauvegardes, vos amis et vos scores). Si un jeu ne peut pas supprimer ses données sur le moment, rien n'est supprimé et vous pouvez réessayer.

## Rapports de crash

Si un jeu envoie un rapport de crash, il contient des informations techniques (version du jeu, système, trace d'erreur) pour corriger les bugs (intérêt légitime). Il n'est pas utilisé pour vous identifier. Les rapports de crash et leurs archives sont conservés 90 jours (durée réglable par le studio), puis supprimés automatiquement, archives comprises ; le studio peut aussi supprimer un groupe de rapports et ses archives à tout moment.

## Vos droits

Vous disposez des droits d'accès, de rectification, d'effacement, d'opposition, de limitation et de portabilité, ainsi que du droit de retirer votre consentement à tout moment. Vous pouvez exporter vos données et supprimer votre compte depuis la page « Mon compte », et vous désinscrire avec le lien présent dans chaque e-mail. Le studio n'a pas encore d'adresse de contact : elle sera affichée ici dès qu'elle existera. Vous pouvez aussi saisir la CNIL (www.cnil.fr) si vous estimez que vos droits ne sont pas respectés.`,
  },
];
