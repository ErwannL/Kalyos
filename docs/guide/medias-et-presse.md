# Médias et presse

## Médias (`Médias`)

La page **Médias** (« Images téléversées ») affiche pour chaque image : **Aperçu**, **Fichier**, **Texte alternatif**.

- **Téléverser une image** : champ « Fichier (PNG, JPEG, WebP ou AVIF, 5 Mo maximum) », texte alternatif, bouton **Téléverser** (« Image téléversée. »). Le type est vérifié sur le contenu réel du fichier : un SVG, ou un autre fichier renommé en `.png`, est refusé.
- **Texte alternatif** : obligatoire, il décrit l'image pour les lecteurs d'écran. **Enregistrer le texte** pour le modifier.
- **Copier l'URL** : copie l'adresse de l'image, utilisable dans une page en Markdown.
- **Supprimer** : owner seulement.

Les images servent de **couverture de jeu** et de **médias du kit de presse**.

**Non testé en réel** : sur Vercel, les médias vont dans un store Vercel Blob (variable `BLOB_READ_WRITE_TOKEN`). Ce stockage n'a été testé qu'avec un client simulé ; la démo et les tests utilisent le disque local.

## Espace presse (`Presse`)

La page publique `/presse` (« Espace presse ») présente : le studio, les jeux, le kit de presse (images téléchargeables) et le contact. Tout se règle dans **Espace presse** (`/admin/presse`) :

| Champ | Effet |
|---|---|
| Présentation du studio (Markdown ; vide = premier paragraphe de la page « studio ») | Section « Le studio » |
| Contact presse (Markdown ; vide = « À compléter ») | Section « Contact presse » |
| Jeux présentés (aucune case cochée = tous les jeux publiés) | Un jeu en brouillon est repéré « (brouillon : non affiché) » et n'est pas montré |
| Médias du kit de presse (choisis parmi les médias de l'admin) | Chaque image est affichée avec un lien de téléchargement. S'il n'y a aucun média : « Aucun média : téléversez d'abord des images dans la page Médias. » |

Cliquez sur **Enregistrer** : « Espace presse enregistré. ». Le texte de l'espace presse n'est pas traduit sur `/en`.
