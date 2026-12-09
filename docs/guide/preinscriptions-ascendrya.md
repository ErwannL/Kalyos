# Préinscriptions Ascendrya

La page **Ascendrya** (`/admin/ascendrya`, tout membre connecté) lit en direct les préinscriptions du site d'Ascendrya, via son admin. **Kalyos ne copie rien** : les données restent chez Ascendrya et sont relues à chaque affichage. Kalyos ne fait aucune écriture chez Ascendrya.

> **Non testé en réel** : la page a été vérifiée contre un faux serveur Ascendrya, pas contre ascendrya.com.

## Ce que vous voyez

- **Chiffres clés** : Préinscriptions (total), Préinscriptions (7 jours), répartition Français / Anglais / Inconnue, Comptes joueurs, Actifs (24 h), Actifs (7 jours).
- Un tableau **Préinscriptions Ascendrya** (Langue, Consentement, e-mail), 50 lignes par page, avec **Filtre de langue** et pagination.
- Le même total de préinscriptions apparaît sur le **Tableau de bord**.

## Adresses e-mail et journal

- **Éditeur** : adresses masquées (« Les adresses e-mail sont masquées pour votre rôle. »).
- **Owner** : adresses en clair. Chaque affichage est inscrit dans le **Journal des consultations** (`/admin/journal`, owner seulement : qui, quand, nombre de lignes, filtres, jamais d'adresse), conservé un an. Si le journal est indisponible, les adresses restent masquées (« Le journal des consultations est indisponible »).

## Messages d'erreur

| Message | Que faire |
|---|---|
| « L'intégration Ascendrya n'est pas configurée… » | Un développeur doit renseigner `ASCENDRYA_ADMIN_USERNAME` et `ASCENDRYA_ADMIN_PASSWORD` |
| « Ascendrya a refusé les identifiants du compte dédié. » | Vérifier le mot de passe du compte `kalyos` |
| « Le compte dédié doit d'abord changer son mot de passe… » | Se connecter une fois avec `kalyos` dans l'admin d'Ascendrya et changer le mot de passe, puis mettre à jour le secret |
| « Ascendrya limite les tentatives de connexion. » | Attendre quelques minutes |
| « Ascendrya est momentanément indisponible. » | Réessayer plus tard (délai maximum 8 secondes) |
