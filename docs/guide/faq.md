# FAQ

**Je ne vois pas un bouton « Supprimer » ou « Générer la clé ».**
Ces actions sont réservées au rôle Propriétaire (owner). Voir [Prise en main](prise-en-main.md).

**J'ai oublié mon mot de passe.**
L'admin n'a pas de réinitialisation. Demandez à un développeur de recréer le compte.

**Mon changement n'apparaît pas sur le site.**
Les pages publiques sont rafraîchies au plus tard 60 secondes après un enregistrement. Vérifiez aussi que le jeu ou la page est **Publié(e)**.

**La page d'un jeu est en 404.**
Elle n'est pas publiée, ou le slug est inconnu.

**Mon texte en HTML s'affiche tel quel.**
C'est voulu : les descriptions et pages sont en Markdown, le HTML brut n'est jamais interprété (sécurité).

**Mon image est refusée.**
PNG, JPEG, WebP ou AVIF uniquement, 5 Mo maximum, et le contenu doit réellement être une image de ce type. Les SVG sont refusés.

**La page Ascendrya affiche une erreur.**
Voir le tableau des messages dans [Préinscriptions Ascendrya](preinscriptions-ascendrya.md).

**Les crashs de mon jeu n'arrivent pas.**
Vérifiez qu'une clé d'ingestion existe (owner) et que la ligne `DataRouterUrl` du jeu est exacte. Un crash déjà reçu n'est pas compté deux fois. Voir [Crashs](crashs.md).

**Combien de temps garde-t-on les crashs ?**
90 jours par défaut, supprimés automatiquement par la tâche quotidienne si `CRON_SECRET` est défini. Voir [Crashs](crashs.md).

**La traduction IA est refusée.**
Pas de clé configurée, quota journalier dépassé (50 000 tokens par membre et par jour par défaut, jour UTC), ou service d'IA indisponible. Voir [Localize](localize.md).

**Le site envoie-t-il la newsletter ?**
Non, pas encore : seul l'e-mail de confirmation existe. Voir [Newsletter](newsletter.md).

**Un score absurde figure dans un classement.**
Réglez les bornes du classement (`Classements`) : les scores hors bornes sont refusés à l'avenir, mais ceux déjà enregistrés restent. Voir [Joueurs et classements](joueurs-et-classements.md).

**Qui voit les adresses e-mail ?**
Les propriétaires, en clair, avec une trace dans le Journal des consultations. Les éditeurs ne voient que des adresses masquées.

**Le site marche-t-il sans 3D ?**
Oui. Sans WebGL, avec un affichage trop lent ou avec la préférence « réduire les animations », l'accueil bascule automatiquement en version 2D légère.

**Qu'est-ce qui n'a jamais été testé pour de vrai ?**
Les liaisons avec GitHub, Discord, Orqea, Ascendrya, Vercel Blob, SMTP, l'API Claude et le plugin Unreal. Voir la [page d'accueil du guide](README.md).
