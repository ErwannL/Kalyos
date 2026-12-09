# Newsletter

## Ce que fait le site aujourd'hui

- Le formulaire **La newsletter du studio** est sur l'accueil. Chaque jeu « En projet » a son formulaire de préinscription (**Me préinscrire**) sur sa page.
- Le visiteur donne son e-mail et coche une case de consentement **non pré-cochée** (« J'accepte de recevoir par e-mail… environ un message par mois au plus… »). Le texte, sa version et la date sont enregistrés. L'adresse IP n'est pas conservée avec l'inscription.
- **Double confirmation** : un e-mail contient un lien de confirmation valable 7 jours. Tant que le visiteur ne clique pas (puis sur le bouton de la page qui s'ouvre), l'inscription reste « En attente » et est supprimée au bout de 7 jours.
- Chaque e-mail contient un lien de **désinscription** en un clic. L'e-mail est envoyé dans la langue choisie à l'inscription (français ou anglais).
- La réponse du formulaire est la même que l'adresse existe ou non : on ne peut pas deviner qui est inscrit.

**Important : le site n'envoie pour l'instant AUCUNE newsletter.** Seul l'e-mail de confirmation existe. L'envoi de messages aux abonnés n'est pas développé : le site collecte et gère le consentement, rien de plus.

## Dans l'admin (`Abonnements`)

- Tableau **Abonnements par liste** (Liste : « Newsletter du studio » ou un jeu ; Confirmés ; En attente), filtre par **Liste**, liste de 50 inscriptions (adresse, statut, **Inscrit le**, **Langue des e-mails**).
- **Éditeur** : adresses masquées. **Owner** : adresses en clair, chaque affichage est inscrit dans le [Journal des consultations](prise-en-main.md).
- **Exporter les confirmés (CSV)** : owner seulement, journalisé. Si le journal est indisponible, l'export n'est pas livré.
- Suppression d'un abonné : owner seulement.
- Si le serveur d'envoi n'est pas configuré, un avertissement rouge l'indique : les inscriptions sont enregistrées mais aucun e-mail de confirmation ne part, elles restent en attente puis sont purgées.

## À savoir avant l'ouverture

- **Non testé en réel** : aucun e-mail n'a encore été envoyé via un vrai serveur SMTP (`SMTP_URL` et `MAIL_FROM`). Faire l'essai complet (inscription, e-mail reçu, confirmation, désinscription) avant l'ouverture.
- Un lien d'e-mail ne marche que si `SITE_URL` est renseigné avec l'adresse publique du site.
- Les inscriptions non confirmées sont purgées par la tâche planifiée quotidienne (`CRON_SECRET` requis) et aussi à chaque nouvelle inscription.
- Un joueur connecté peut gérer ses abonnements depuis **Mon compte** (seulement ceux faits depuis ce compte).
