# Joueurs et classements

Un joueur crée **un seul compte Kalyos** pour tous les jeux du studio : `/compte/inscription` (« Créer un compte Kalyos »), `/compte/connexion`, puis **Mon compte** (`/compte`). L'inscription demande e-mail, pseudo, mot de passe de 12 caractères minimum et l'acceptation de la politique de confidentialité (case non pré-cochée).

Dans **Mon compte**, le joueur peut exporter toutes ses données (JSON) et **Supprimer mon compte** (confirmation par mot de passe) : le compte, les sessions, les jetons de jeu, sauvegardes, succès et scores sont réellement effacés.

Les jeux Unreal utilisent l'API REST v1 et le plugin du dossier `sdk/unreal/KalyosSDK`. **Non testé en réel** : le plugin n'a jamais été compilé ni lancé dans un vrai projet Unreal ; seule l'API a été testée. Documentation technique : [API v1](../api-v1.md).

## Succès (`Éditer un jeu` > **Succès**)

Formulaire **Créer un succès** : Clé (a-z, 0-9, `_ . -`, 64 caractères au plus, **fixe après création**), nom, description, case **Succès caché** (nom et description masqués tant qu'il n'est pas débloqué). Le déblocage par le jeu est sans effet s'il a déjà eu lieu. Suppression : owner seulement.

## Classements (`Éditer un jeu` > **Classements**)

Formulaire **Créer un classement** :

- **Ordre** (fixe après création) : **Décroissant** (le plus grand score gagne) ou **Croissant** (le plus petit score gagne, par exemple un chrono). Il ne peut pas être changé après coup, car cela fausserait les meilleurs scores.
- **Score minimum accepté** (entier, 0 par défaut) et **Score maximum accepté** (entier, 1 000 000 000 par défaut).
- Le minimum doit être inférieur ou égal au maximum.

Le tableau des classements affiche l'ordre et les **Bornes du score** (« 0 à 1000000000 »).

### Bornes de score

- Un score envoyé par un jeu **hors des bornes** (inclusives) est refusé (erreur 422 `score_out_of_range`, qui renvoie les bornes) et n'est **pas enregistré**.
- Modifier les bornes ne supprime ni ne corrige les scores déjà enregistrés.
- Seul le meilleur score de chaque joueur compte (selon l'ordre). Un joueur ne peut envoyer que 30 scores par minute.
- Les bornes limitent les valeurs absurdes mais **ne prouvent pas qu'un score est honnête** : le score est envoyé par le jeu, il n'est pas signé.
- Le top 10 de chaque classement se lit par l'API (pseudos seulement) : Kalyos n'a plus de page publique par jeu.

## Sauvegardes cloud

Chaque joueur dispose de 10 emplacements d'1 Mo par jeu. Les écritures sont limitées à 30 par minute et par joueur et par jeu (au-delà : 429 avec `Retry-After`). Cette limite se règle avec `SAVE_WRITE_LIMIT_PER_MIN` (entier ≥ 1, défaut 30).

## Chiffres

Le tableau de bord compte les joueurs actifs (24 h, 7 jours, 30 jours) d'après l'activité des jetons de jeu et les connexions web. Avec un jeu filtré, seule l'activité des jetons de ce jeu est comptée.
