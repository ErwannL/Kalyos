# Jeux et pages

## Jeux (`Jeux`)

La page **Jeux** liste les jeux du studio « dans l'ordre d'affichage ». Pour chaque jeu : **Monter** / **Descendre** (ordre sur le site), **Publier** / **Dépublier**, **Éditer**, et **Supprimer** (owner seulement, avec confirmation).

**Créer un jeu** : bouton **Créer un jeu** puis formulaire **Nouveau jeu** :

| Champ | À savoir |
|---|---|
| Nom | |
| Slug (minuscules, chiffres, tirets) | Identifiant du jeu (API, ancienne adresse `/jeux/<slug>` redirigée vers le site du projet). Unique, certains slugs sont réservés. |
| Accroche | Obligatoire, 300 caractères au plus |
| Description | Markdown ; le HTML brut est affiché comme du texte, pas interprété |
| Genre | Obligatoire |
| Statut | **En cours** ou **En projet**. Un jeu « En projet » affiche un formulaire de préinscription sur sa page |
| Couleur d'accent | Format `#rrggbb` |
| Lien externe (https, facultatif) | |
| Repo GitHub (owner/nom, facultatif) | Voir [Releases GitHub](releases-github.md) |
| Image de couverture | Choisie parmi les [médias](medias-et-presse.md) déjà téléversés |
| Jeu provisoire (affiche « Bientôt dévoilé ») | Pour annoncer un projet avant son contenu ; plus aucun jeu du seed n'est provisoire |
| Publié | Un jeu non publié n'existe pas pour le public (404) |

Cliquez sur **Créer le jeu**. Un jeu publié apparaît dans le cube de l'accueil (`/`) et sur `/presse`. Kalyos n'a plus de page par jeu : le jeu renvoie à son **Lien externe** (son propre site) ; sans lien externe, il est affiché sans être cliquable. Les anciennes adresses `/jeux` et `/jeux/<slug>` redirigent vers ce site, ou vers l'accueil.

Depuis **Éditer un jeu** vous accédez aussi à : **Succès**, **Classements** (voir [Joueurs et classements](joueurs-et-classements.md)), **Crashs** et au bloc **Crash reports et télémétrie** (clé d'ingestion, voir [Crashs](crashs.md)), ainsi qu'au bloc **Releases GitHub**.

Le site se met à jour en moins d'une minute après un enregistrement (les pages publiques sont mises en cache 60 secondes, et l'admin demande leur rafraîchissement).

## Pages (`Pages`)

La page **Pages** liste les « Pages éditoriales » (Titre, Adresse). Le seed en crée trois : `studio` (« Le studio »), `mentions-legales` et `confidentialite`. **Créer une page** donne : Titre, Slug (adresse : `/slug`), Contenu (Markdown, HTML brut non interprété), Publiée. Suppression : owner seulement.

Points d'attention :

- Les pages `mentions-legales` et `confidentialite` contiennent encore des champs « À compléter » (adresse, contact, hébergeur). La politique de confidentialité a été rédigée par l'équipe de développement **sans relecture juridique** : à relire avant l'ouverture au public.
- Le contenu saisi n'est pas traduit : sur `/en`, il est affiché tel quel avec l'avis « Content available in French only. ».
