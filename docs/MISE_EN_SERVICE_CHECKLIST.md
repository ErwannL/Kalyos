# Checklist de mise en service (pour Erwann)

À cocher dans l'ordre. Chaque étape se termine par un **CONTRÔLE** : une commande `curl` ou une action visible qui prouve que ça marche.
Les détails et les raisons sont dans le [README](../README.md#mise-en-service-pour-erwann) ; cette liste n'en est que le fil conducteur.
Elle a été répétée à blanc (clone neuf, base vide, valeurs factices, aucun service externe) : voir « Répétition à blanc » dans le README.
Les étapes réelles (Vercel, Turso, Blob, SMTP, GitHub, Ascendrya, Discord) n'ont **pas** été exécutées contre de vrais services.

Convention : `URL` = l'adresse du site (d'abord `https://<projet>.vercel.app`, puis votre domaine après l'étape 11).
Dans les commandes, remplacez `$URL` par cette adresse. Les commandes `npm run …` se lancent depuis n'importe quel terminal avec Node 22 et le dépôt cloné
(une session Claude Code web convient), après `npm ci`. **Ne collez jamais un secret dans un fichier committé ni dans une carte Orqea.**

## A. Services à créer

1. [ ] **Turso : créer la base `kalyos`** (turso.tech, région proche des fonctions Vercel).
   - `DATABASE_URL` : tableau de bord Turso > la base > URL (`libsql://kalyos-<org>.turso.io`), ou `turso db show kalyos --url`.
   - `DATABASE_AUTH_TOKEN` : `turso db tokens create kalyos`.
   - **CONTRÔLE** : `turso db shell kalyos "select 1"` affiche `1` (ou, dans le tableau de bord Turso, la base est « Active »).

2. [ ] **Vercel : créer le projet** (Add New > Project > importer `ErwannL/Kalyos`, framework Next.js).
   - Settings > General > Node.js Version : **22.x**. Install Command : `npm ci`. Build Command : `npm run build`.
   - Ne pas encore remplir les variables (étape 5).
   - **CONTRÔLE** : le projet existe, l'onglet Deployments montre un premier build (il peut réussir sans aucune variable : le build n'a besoin ni de base ni de secret).

3. [ ] **Vercel Blob public (médias).** Vercel > le projet > Storage > Create > Blob, accès **Public**, puis « Connect Project ».
   - Vercel pose `BLOB_READ_WRITE_TOKEN` (Settings > Environment Variables). `BLOB_PUBLIC_BASE_URL` : inutile, sauf si l'URL publique du store ne se déduit pas du jeton (valeur : `https://<id>.public.blob.vercel-storage.com`, visible dans le store).
   - **CONTRÔLE** : Settings > Environment Variables montre `BLOB_READ_WRITE_TOKEN` (valeur masquée). Le test réel est fait en section C (#238).

4. [ ] **Vercel Blob privé (archives de crash), un second store.** Storage > Create > Blob, accès **Private**, nom distinct (par exemple `kalyos-crash`), puis « Connect Project »
   avec le préfixe de variable `BLOB_CRASH` si Vercel le propose ; sinon, ouvrir le store > onglet `.env.local` / « Show secret », copier le jeton et le saisir à la main
   dans Vercel sous le nom **`BLOB_CRASH_READ_WRITE_TOKEN`**.
   - Sans cette variable, **aucune archive de crash n'est conservée** (elle n'est jamais écrite dans le store public) : le rapport est classé, l'admin affiche « archive non conservée ».
   - **CONTRÔLE** : les deux variables `BLOB_READ_WRITE_TOKEN` et `BLOB_CRASH_READ_WRITE_TOKEN` existent et ont des valeurs **différentes** (le jeton d'un store privé ne doit pas être celui du public).

## B. Variables, base, comptes, premier déploiement

5. [ ] **Saisir toutes les variables** dans Vercel > Settings > Environment Variables (environnement **Production**). Tableau complet ci-dessous.
   - **CONTRÔLE** : après l'étape 8, la page `/admin/connexion` charge et la connexion fonctionne (variables lues). Rien d'autre à vérifier ici : un secret mal collé se voit aux contrôles des étapes concernées.

   | Variable | Où trouver la valeur | Obligatoire |
   |---|---|---|
   | `DATABASE_URL` | Turso (étape 1) | oui |
   | `DATABASE_AUTH_TOKEN` | Turso (étape 1) | oui |
   | `TRUST_PROXY_HEADER` | Écrire `x-real-ip` (Vercel pose cet en-tête) | oui (sinon plus de limite par IP) |
   | `SITE_URL` | L'URL publique définitive, **sans slash final** (`https://kalyos.example`). À mettre à jour après l'étape 11 | oui (liens des e-mails) |
   | `CRON_SECRET` | Inventez-la : `openssl rand -hex 32` | oui (sans elle le cron répond 503) |
   | `BLOB_READ_WRITE_TOKEN` | Étape 3 | oui sur Vercel |
   | `BLOB_CRASH_READ_WRITE_TOKEN` | Étape 4 | oui pour garder les archives de crash |
   | `BLOB_PUBLIC_BASE_URL` | Facultatif, voir étape 3 | non |
   | `SMTP_URL`, `MAIL_FROM` | Étape 9 | oui pour envoyer les e-mails |
   | `GITHUB_WEBHOOK_SECRET` | Inventez-la : `openssl rand -hex 32` ; la même valeur va dans GitHub (étape 12) | oui pour #200 |
   | `GITHUB_TOKEN` | github.com > Settings > Developer settings > Fine-grained tokens, lecture seule des repos publics | non |
   | `ASCENDRYA_API_URL` | `https://ascendrya.com` | oui pour #201 |
   | `ASCENDRYA_ADMIN_USERNAME` | `kalyos` (étape 13) | oui pour #201 |
   | `ASCENDRYA_ADMIN_PASSWORD` | Le mot de passe choisi à l'étape 13 | oui pour #201 |
   | `DISCORD_PUBLIC_KEY` | Developer Portal > l'application > General Information > Public Key | oui pour #205 |
   | `DISCORD_RELEASES_WEBHOOK_URL` | Salon d'annonces > Modifier le salon > Intégrations > Webhooks > Nouveau webhook > Copier l'URL | non (sans lui, pas d'annonce) |
   | `ORQEA_API_URL`, `ORQEA_API_TOKEN`, `ORQEA_BUG_LIST_ID`, `ORQEA_CREATE_CARD_PATH` | Orqea : URL de base, jeton d'API, id de la colonne des bugs, route de création (défaut `/api/cards`, à confirmer) | non (sans eux, `/bug` enregistre en base : `/admin/bugs`) |
   | `ANTHROPIC_API_KEY` | console.anthropic.com > API keys, clé dédiée avec limite de dépense | non (sinon « Traduire (IA) » est refusé) |
   | `LOCALIZE_MODEL`, `LOCALIZE_DAILY_TOKEN_LIMIT`, `LOCALIZE_ANTHROPIC_BASE_URL`, `CLAUDE_API_KEY` | Facultatifs, défauts dans le README | non |
   | `CRASH_RETENTION_DAYS`, `SAVE_WRITE_LIMIT_PER_MIN` | Facultatifs (défauts 90 et 30) | non |
   | `UPLOAD_DIR`, `CRASH_UPLOAD_DIR` | Ne servent que sans jeton Blob : ne pas les définir sur Vercel | non |

   **Jamais en production** : `MAILER`, `E2E_TEST_ROUTES`, `LOCALIZE_TRANSLATOR`, et ne mettez pas `ADMIN_PASSWORD` ni `DISCORD_APPLICATION_ID` / `DISCORD_BOT_TOKEN` / `DISCORD_GUILD_ID` sur Vercel
   (ils ne servent qu'aux commandes `npm run` des étapes 6, 7 et 14, lancées depuis un terminal).

6. [ ] **Migrations sur Turso.** Dans un terminal :
   ```bash
   export DATABASE_URL='libsql://…' DATABASE_AUTH_TOKEN='…'
   npm ci && npm run db:migrate && npm run db:seed
   ```
   - **CONTRÔLE** : `Migrations appliquées.` puis `Seed : 6 jeu(x) et 3 page(s) ajouté(s).` (relancer `db:migrate` est sans danger ; relancer `db:seed` affiche 0 ajout).
     Dans Turso : `turso db shell kalyos "select slug from games"` liste `ascendrya`, `lumiraw` et `projet-3` à `projet-6`.

7. [ ] **Compte owner (puis Ti Pierre et Akan).** Avec les mêmes `DATABASE_URL` et `DATABASE_AUTH_TOKEN` exportés :
   ```bash
   ADMIN_PASSWORD='<12 caractères minimum>' npm run admin:create -- --email <votre-email> --name "Erwann" --role owner
   ```
   Répéter avec `--role editor` (ou `owner`) pour Ti Pierre et Akan, un mot de passe par compte.
   - **CONTRÔLE** : `Compte créé : <email> (owner).` ; la même commande relancée répond `Un compte existe déjà avec cet e-mail.`

8. [ ] **Premier déploiement.** Vercel > Deployments > Redeploy (toujours redéployer après avoir changé des variables).
   - **CONTRÔLE** (remplacer `$URL`) :
     ```bash
     for p in / /en /presse /admin/connexion; do echo "$p $(curl -s -o /dev/null -w '%{http_code}' $URL$p)"; done   # 200 partout
     curl -s -o /dev/null -w '%{http_code}\n' $URL/api/v1/me                                                      # 401 (l'API répond ; il n'y a pas de route de santé dédiée)
     curl -s -o /dev/null -w '%{http_code}\n' $URL/api/test/mails                                                  # 404 : routes de test absentes
     ```
     Puis dans un navigateur : connexion à `/admin/connexion` avec chacun des comptes (le tableau de bord s'affiche), et lecture de `/mentions-legales` et `/confidentialite`.

## C. E-mails, cron, domaine

9. [ ] **SMTP.** Auprès de l'hébergeur de messagerie d'Erwann : hôte, port (465 conseillé), compte. `SMTP_URL=smtps://<utilisateur>:<mot de passe encodé en pourcent>@<serveur>:465`,
   `MAIL_FROM="Kalyos <no-reply@<votre-domaine>>"`. Vérifier SPF et DKIM du domaine expéditeur. Redéployer.
   - **CONTRÔLE** : sur le site, s'inscrire à la newsletter avec une adresse à vous : l'e-mail de confirmation arrive (objet « Confirmez votre inscription à la newsletter Kalyos », ou en anglais via `/en`),
     le lien l'ouvre dans la bonne langue, et `/admin/abonnements` n'affiche pas l'avertissement « aucun e-mail ne part ». Se désinscrire ensuite par le lien de l'e-mail.

10. [ ] **Cron quotidien** (déjà déclaré dans `vercel.json` : `/api/cron/purge-abonnements`, 03:17 UTC ; Vercel envoie `Authorization: Bearer $CRON_SECRET`).
    - **CONTRÔLE** (3 commandes) :
      ```bash
      curl -s -w ' %{http_code}\n' $URL/api/cron/purge-abonnements                                              # 401 sans secret
      curl -s -w ' %{http_code}\n' -H 'Authorization: Bearer mauvais' $URL/api/cron/purge-abonnements           # 401
      curl -s -w ' %{http_code}\n' -H "Authorization: Bearer $CRON_SECRET" $URL/api/cron/purge-abonnements      # {"purged":0,"crashes":{…}} 200
      ```
      (un `503` signifie que `CRON_SECRET` n'est pas défini sur le déploiement). Vercel > projet > Settings > Cron Jobs liste la tâche ; le lendemain, Logs montre une exécution 200.

11. [ ] **Domaine.** Vercel > Settings > Domains > Add, puis créer chez votre registrar l'enregistrement DNS indiqué (CNAME `cname.vercel-dns.com` ou A, selon ce que Vercel affiche).
    Mettre `SITE_URL` au domaine définitif, redéployer, puis **reprendre dans l'ordre les URLs saisies ailleurs** (webhook GitHub étape 12, Interactions Endpoint URL Discord étape 14).
    - **CONTRÔLE** :
      ```bash
      curl -sI https://<domaine>/ | head -1                                  # HTTP/2 200
      curl -sI https://<domaine>/ | grep -i strict-transport-security        # présent (HTTPS actif)
      ```
      et le cadenas dans le navigateur ; le lien de confirmation d'un nouvel e-mail de newsletter commence par le nouveau domaine.

## D. Liaisons

12. [ ] **Webhook GitHub sur `idleproject`.** github.com/ErwannL/idleproject > Settings > Webhooks > Add webhook : Payload URL `https://<domaine>/api/webhooks/github`,
    Content type `application/json`, Secret = la valeur de `GITHUB_WEBHOOK_SECRET`, événement unique **Releases**, Active. Puis dans `/admin/jeux`, ouvrir Ascendrya : « Repo GitHub » = `ErwannL/idleproject`.
    - **CONTRÔLE** : GitHub > Webhooks > la livraison `ping` est verte (200, corps `{"ok":true,"message":"pong"}`). Et depuis un terminal : un appel non signé est refusé :
      `curl -s -w ' %{http_code}\n' -X POST -H 'X-GitHub-Event: ping' -H 'content-type: application/json' -d '{}' https://<domaine>/api/webhooks/github` → `401` (un `503` = `GITHUB_WEBHOOK_SECRET` absent).

13. [ ] **Compte « kalyos » dans l'admin d'Ascendrya.** `https://ascendrya.com/admin` : créer l'utilisateur `kalyos` avec un mot de passe fort, **se connecter une première fois avec ce compte et changer le mot de passe**
    (tant qu'il doit être changé, l'API répond 403). Saisir `ASCENDRYA_API_URL`, `ASCENDRYA_ADMIN_USERNAME=kalyos` et `ASCENDRYA_ADMIN_PASSWORD` (le nouveau) dans Vercel, redéployer. Ne rien modifier d'autre dans Ascendrya ni dans `idleproject`.
    - **CONTRÔLE** : `/admin/ascendrya` (connecté) affiche total, 7 derniers jours et liste des préinscriptions, et non « non configuré » ou un message d'erreur.

14. [ ] **Application Discord.** https://discord.com/developers/applications > New Application ; noter l'**Application ID** et la **Public Key** (General Information) ; onglet Bot > Reset Token (`DISCORD_BOT_TOKEN`).
    - a. Mettre `DISCORD_PUBLIC_KEY` dans Vercel, **redéployer**.
    - **CONTRÔLE a** : `curl -s -w ' %{http_code}\n' -X POST -H 'content-type: application/json' -d '{"type":1}' https://<domaine>/api/discord/interactions` → `{"message":"Signature invalide."} 401` (un `503` = clé absente).
    - b. General Information > **Interactions Endpoint URL** = `https://<domaine>/api/discord/interactions` > Save.
    - **CONTRÔLE b** : Discord enregistre sans erreur (il envoie un PING signé ; un échec affiche « could not be verified »).
    - c. Inviter le bot : OAuth2 > URL Generator, scopes `applications.commands` et `bot`, ouvrir l'URL générée, choisir le serveur de test.
    - **CONTRÔLE c** : le bot apparaît dans la liste des membres du serveur de test.
    - d. Enregistrer les commandes depuis un terminal (secrets en variables d'environnement du terminal, pas dans un fichier committé ; `DISCORD_GUILD_ID` = clic droit sur le serveur de test > Copier l'identifiant, mode développeur activé) :
      ```bash
      DISCORD_APPLICATION_ID=… DISCORD_BOT_TOKEN=… DISCORD_GUILD_ID=… npm run discord:register
      ```
    - **CONTRÔLE d** : `3 commande(s) enregistrée(s) sur le serveur de test.` et, dans Discord, taper `/` propose `/stats`, `/release` et `/bug`.
    - e. Annonces : `DISCORD_RELEASES_WEBHOOK_URL` (étape 5) renseigné et redéployé.
    - **CONTRÔLE e** : `curl -s -o /dev/null -w '%{http_code}\n' -H 'content-type: application/json' -d '{"content":"Test Kalyos"}' "$DISCORD_RELEASES_WEBHOOK_URL"` → `204`, et le message « Test Kalyos » apparaît dans le salon d'annonces.

15. [ ] **Orqea (facultatif).** Voir le tableau de l'étape 5. **CONTRÔLE** : `/bug` dans Discord renvoie le lien d'une carte ; sinon le bug apparaît dans `/admin/bugs` (rien n'est perdu).

16. [ ] **Vrai CrashReportClient (Unreal).** Dans le projet UE5 du jeu, régler `DataRouterUrl` (DefaultEngine.ini, section `[CrashReportClient]`) sur l'URL affichée dans `/admin/jeux` pour le jeu, de la forme `https://<domaine>/api/crash/unreal/<slug-du-jeu>/<clé>` (voir docs/api-v1.md, section crash), puis provoquer un crash volontaire dans un build de test (commande console `debug crash`). **CONTRÔLE** : le CrashReportClient envoie le rapport, et celui-ci apparaît dans `/admin/crashs`, rangé sous la bonne version.

17. [ ] **Relire les textes légaux** (`/admin/pages` : `mentions-legales` « À compléter », `confidentialite`).
    **CONTRÔLE** : plus aucune mention « À compléter » sur `/mentions-legales` (`curl -s $URL/mentions-legales | grep -c "À compléter"` → `0`).

## Ce qui fera passer les cartes en Fait

À exécuter une fois les étapes 1 à 15 cochées. Chaque ligne donne l'action et la preuve à mettre en commentaire de la carte (capture ou sortie de commande, sans secret).

- [ ] **#200 : release `idleproject` → changelog.**
  1. Sur github.com/ErwannL/idleproject, publier une release de test (par exemple `v0.0.0-test`, **pas** une prerelease, pour qu'elle déclenche aussi le bandeau) ; ou GitHub > Settings > Webhooks > Recent Deliveries > Redeliver une livraison `release`.
  2. **CONTRÔLE** : la livraison GitHub est verte (200) ; `https://<domaine>/jeux/ascendrya` affiche le changelog avec cette release et le bandeau « Mise à jour disponible : v0.0.0-test » ;
     `curl -s https://<domaine>/api/jeux/ascendrya/derniere-version` renvoie `{"tag":"v0.0.0-test",…}` ; l'annonce Discord est arrivée **une seule fois** (rejouer la livraison ne la double pas).
  3. Nettoyage : supprimer la release de test sur GitHub (le webhook `deleted` la retire de la page).

- [ ] **#201 : préinscriptions visibles.**
  1. Étape 13 faite.
  2. **CONTRÔLE** : `/admin/ascendrya` affiche les préinscriptions réelles d'Ascendrya (total cohérent avec `https://ascendrya.com/admin`, e-mails masqués pour un `editor`, en clair pour un `owner`) ; le tableau de bord `/admin` montre le même total.

- [ ] **#205 : commande slash testée.**
  1. Étape 14 faite, sur le serveur de test.
  2. Dans Discord : `/stats` (embed avec joueurs actifs, crashs 7 j, dernière release), `/stats jeu:Ascendrya`, `/release`, puis `/bug titre:test description:essai jeu:Ascendrya`.
  3. **CONTRÔLE** : les trois commandes répondent sans « L'application ne répond pas » ; `/bug` répond (en éphémère) avec un lien de carte Orqea ou, sans Orqea, la ligne apparaît dans `/admin/bugs` ; un titre contenant `@everyone` ne notifie personne ; le 6e `/bug` en moins d'une heure est refusé.

- [ ] **#238 : upload d'un média puis d'un crash, URL publique ou non.**
  1. **Média (public)** : `/admin/medias` > téléverser un PNG avec un texte alternatif. Copier l'URL `/media/<clé>` affichée.
     **CONTRÔLE** :
     ```bash
     curl -sI $URL/media/<clé>.png | head -3                       # 308 vers https://<id>.public.blob.vercel-storage.com/media/<clé>.png
     curl -s -o /dev/null -w '%{http_code}\n' "https://<id>.public.blob.vercel-storage.com/media/<clé>.png"   # 200, sans cookie ni jeton : l'URL est publique
     ```
     Dans Vercel > Storage > store public : le fichier `media/<clé>.png` est présent. Le supprimer depuis `/admin/medias` le retire aussi du store.
  2. **Crash (non public)** : `/admin/jeux/<id d'Ascendrya>` (owner) > générer la clé d'ingestion, copier la ligne `DataRouterUrl`. Depuis le dépôt :
     ```bash
     npm run crash:sample                                          # écrit crash-test.cr1 (archive factice, aucun moteur Unreal nécessaire)
     curl -s -w ' %{http_code}\n' -X POST --data-binary @crash-test.cr1 "<DataRouterUrl>?AppVersion=0.0.1"
     ```
     **CONTRÔLE** :
     - réponse `{"id":"…","duplicate":false} 200` (la renvoyer à l'identique donne `"duplicate":true`) ; le crash apparaît classé dans `/admin/crashs` sous la version `0.0.1` ;
     - l'archive est **conservée** : `/admin/crashs/<groupe>` propose le téléchargement, et `curl -s -o /dev/null -w '%{http_code}\n' $URL/admin/crashs/rapport/<id du rapport>` sans cookie renvoie `307` (redirection vers la connexion), alors que connecté, le téléchargement renvoie le fichier (`Cache-Control: private, no-store`) ;
     - **non publique** : dans Vercel > Storage, le fichier `crash/<hex>.cr1` est dans le store **privé** et **absent** du store public (aucun dossier `crash/` dans le store public) ; son URL de blob, ouverte sans jeton, est refusée (401/403).
     - si l'admin affiche « archive non conservée (store privé non configuré) », `BLOB_CRASH_READ_WRITE_TOKEN` manque : revoir l'étape 4.
  3. Joindre les deux sorties à la carte, puis supprimer le média de test (et le groupe de crash de test depuis `/admin/crashs/<id>`, owner).
