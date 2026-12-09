# Prise en main

## Se connecter

1. Allez sur `/admin` de votre site : sans session, vous êtes redirigé vers **Connexion à l'admin** (`/admin/connexion`).
2. Saisissez votre **Adresse e-mail** et votre **Mot de passe**, puis cliquez sur **Se connecter**.
3. Vous arrivez sur le **Tableau de bord** (« Bonjour <votre nom> »). Votre session dure 7 jours.

Pour vous déconnecter, utilisez **Se déconnecter** en bas du tableau de bord.

Après 5 échecs en 15 minutes, la connexion répond « Trop de tentatives. Réessayez plus tard. » (la limite est comptée par adresse e-mail, et par adresse IP quand le déploiement est configuré pour la lire).

Les comptes sont créés par un owner (voir ci-dessous) ou par la ligne de commande `admin:create` lors de la mise en service. **L'admin ne propose pas de changement ni de réinitialisation de mot de passe** : en cas d'oubli, demandez à un développeur.

## Les deux rôles

Votre rôle s'affiche sur le tableau de bord (« Rôle : Propriétaire » ou « Éditeur »).

| Action | Éditeur | Propriétaire (owner) |
|---|---|---|
| Créer et éditer jeux, pages, succès, classements, espace presse | oui | oui |
| Téléverser un média, changer son texte alternatif | oui | oui |
| Importer les releases, changer le statut d'un crash, lancer une traduction Localize | oui | oui |
| Voir les adresses e-mail des préinscrits Ascendrya et des abonnés | masquées (`j***@exemple.fr`) | en clair, et l'affichage est journalisé |
| Supprimer un jeu, une page, un média, un succès, un classement, un abonné, un projet ou fichier Localize | non | oui |
| Générer ou renouveler la clé de crash d'un jeu | non | oui |
| Supprimer un groupe de crashs | non | oui |
| Exporter les abonnés confirmés (CSV) | non | oui |
| **Utilisateurs** (créer un compte), **Journal des consultations** | non (403 « Accès refusé ») | oui |

Un bouton absent pour un éditeur n'est pas qu'une question d'affichage : le serveur refuse l'action dans tous les cas.

### Créer un compte (owner)

Tableau de bord, lien **Gérer les utilisateurs** : formulaire **Créer un compte** (nom, e-mail, rôle, mot de passe de 12 caractères minimum), puis **Créer le compte**.

## Changer la langue de l'admin

Sur le tableau de bord, le formulaire **Langue de l'interface d'admin** propose **Français** et **English** ; cliquez sur **Changer de langue**. Le choix est enregistré sur votre compte (chaque membre a la sienne) et s'applique à tout l'admin. Les contenus que vous saisissez (noms de jeux, pages, changelogs) ne sont jamais traduits.

Cela ne change pas le site public, qui est en français à la racine et en anglais sous `/en`.

## Le tableau de bord

Sous les liens (Jeux, Pages, Médias, Presse, Crashs, Bugs, Ascendrya, Abonnements, Localize), le tableau de bord affiche : joueurs actifs (24 h, 7 jours, 30 jours) et leur courbe, rapports de crash des 30 derniers jours par version et top 5 des groupes ouverts, dernière release par jeu, préinscriptions Ascendrya, abonnements. Le menu **Jeu** filtre l'ensemble, **Actualiser** recharge. Si une source est en erreur, seul son bloc affiche l'erreur.

## Bugs signalés

La page **Bugs** (`/admin/bugs`) liste les signalements Discord (`/bug`) enregistrés ici quand Orqea n'est pas configuré ou ne répond pas. Voir [Discord](discord.md).
