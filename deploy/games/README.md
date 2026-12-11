# Kalyos sur le serveur « games »

Kalyos est le portail du studio : `https://games.unicorn-geological.ts.net` (Funnel Tailscale) ouvre Kalyos, qui
renvoie vers les projets :

| Projet | Adresse | Servi par |
|---|---|---|
| Kalyos (portail) | https://games.unicorn-geological.ts.net | `kalyos.service` (Next.js, 127.0.0.1:3100) |
| Ascendrya (projet 1) | https://ascendrya.com | `idle-rpg.service` (127.0.0.1:8787) via Caddy, ports 80/443 de la Freebox |
| Lumiraw (projet 2) | https://games.unicorn-geological.ts.net:8443 | Caddy (site statique, 127.0.0.1:8790), voir le dépôt Manga `deploy/games/` |

Chemin d'une requête sur le Funnel (443) :

```
Internet -> Funnel Tailscale -> /api/hooks/deploy        -> webhook Ascendrya (9001)
                             -> /api/hooks/kalyos        -> webhook Kalyos (9002, kalyos-hook.mjs)
                             -> /                        -> Caddy 127.0.0.1:8780 (kalyos-funnel.caddy)
                                                              /api/<routes Ascendrya> -> idle-rpg (8787)  (anciennes applis)
                                                              /play*                  -> https://ascendrya.com/play
                                                              le reste                -> Kalyos (3100)
```

Les routes API de Kalyos (`/api/abonnement`, `auth`, `crash`, `cron`, `discord`, `jeux`, `test`, `v1`, `webhooks`) et
celles d'Ascendrya n'ont aucun préfixe commun.

## Build : GitHub Actions, pas le serveur

À chaque push sur `main`, `.github/workflows/deploy-games.yml` construit Kalyos en mode autonome
(`NEXT_OUTPUT=standalone`, ~100 Mo), y ajoute `public/`, `drizzle/` et trois scripts groupés (`migrate.mjs`,
`seed.mjs`, `admin-create.mjs`), le démarre à l'essai (base vide, migrations, seed, compte jetable, accueil, image OG)
puis publie le résultat sur la branche **`deploy-games`** (réécrite à chaque build : ne pas y travailler). Un push sur
`test/deploy-games` publie sur `deploy-games-test`. Le serveur (Celeron sans AVX, 3 Go) ne construit plus rien.

## Fichiers sur le serveur

- `/srv/kalyos/app` : lien vers la version en ligne (`/srv/kalyos/releases/<commit de deploy-games>`, 3 gardées).
- `/srv/kalyos/deploy.git` : copie locale de la branche de déploiement.
- `/srv/kalyos/data` : base SQLite (`kalyos.db`), médias (`uploads/`), archives de crash (`crash-reports/`).
- `/srv/kalyos/backups` : copie de la base avant chaque mise à jour (10 dernières).
- `/etc/kalyos.env` (`640 root:kalyos`) : variables (voir `.env.example`). Au minimum :
  `DATABASE_URL=file:/srv/kalyos/data/kalyos.db`, `UPLOAD_DIR=/srv/kalyos/data/uploads`,
  `CRASH_UPLOAD_DIR=/srv/kalyos/data/crash-reports`, `SITE_URL=https://games.unicorn-geological.ts.net`.
- `/etc/kalyos-update.env` (facultatif) : `DEPLOY_BRANCH=deploy-games-test` pour essayer une branche de test.
- `/etc/caddy/sites/kalyos-funnel.caddy` : ce dossier, importé par `/etc/caddy/Caddyfile` (`import sites/*.caddy`).

## Mise à jour

- `kalyos-update.timer` lance `/usr/local/sbin/kalyos-update` toutes les 2 minutes ;
- le webhook GitHub du dépôt (événement push, `https://games.unicorn-geological.ts.net/api/hooks/kalyos`, secret dans
  `/etc/kalyos-hook.env`, jamais committé) la lance aussitôt que GitHub Actions a publié `deploy-games`
  (`kalyos-hook.mjs` sur 127.0.0.1:9002 vérifie la signature HMAC puis écrit `/var/lib/kalyos/deploy.trigger`,
  surveillé par `kalyos-update.path`).

Si la branche a changé : extraction dans `releases/<commit>`, sauvegarde de la base, `node migrate.mjs`, bascule
atomique du lien `/srv/kalyos/app`, redémarrage, vérification de `/` ; en cas d'échec, retour à la version
précédente (vérifiée à son tour) et commit noté dans `/srv/kalyos/failed` (pas réessayé, sauf `--force`).
Compter 2 à 4 minutes entre le push et la mise en ligne (build GitHub compris).

```sh
journalctl -u kalyos-update -u kalyos-hook -u kalyos     # journaux
sudo systemctl start kalyos-update                         # forcer une vérification
sudo env DEPLOY_BRANCH=deploy-games /usr/local/sbin/kalyos-update --force
```

## Installation (une fois)

```sh
sudo useradd --system --home-dir /srv/kalyos --create-home --shell /usr/sbin/nologin kalyos
sudo install -d -o kalyos -g kalyos /srv/kalyos/releases /srv/kalyos/data
sudo install -m 755 kalyos-update /usr/local/sbin/ && sudo install -m 755 kalyos-hook.mjs /usr/local/sbin/
sudo install -m 644 kalyos.service kalyos-update.service kalyos-update.timer kalyos-update.path kalyos-hook.service /etc/systemd/system/
sudo install -d /etc/caddy/sites && sudo install -m 644 kalyos-funnel.caddy /etc/caddy/sites/
sudo install -d -o kalyos -g kalyos -m 750 /var/lib/kalyos && sudo -u kalyos touch /var/lib/kalyos/deploy.trigger
# /etc/kalyos.env et /etc/kalyos-hook.env (KALYOS_HOOK_SECRET aléatoire, KALYOS_HOOK_TRIGGER=/var/lib/kalyos/deploy.trigger,
# KALYOS_HOOK_PORT=9002, KALYOS_HOOK_BRANCH=deploy-games ; 640 root:kalyos), même secret dans le webhook GitHub. Puis :
sudo systemctl daemon-reload && sudo /usr/local/sbin/kalyos-update --force
sudo runuser -u kalyos -- bash -c 'cd /srv/kalyos/app && set -a && . /etc/kalyos.env && set +a && node seed.mjs'
sudo systemctl enable --now kalyos kalyos-update.timer kalyos-update.path kalyos-hook && sudo systemctl reload caddy
sudo tailscale funnel --bg --set-path / http://127.0.0.1:8780
sudo tailscale funnel --bg --set-path /api/hooks/kalyos http://127.0.0.1:9002
```

Compte admin (à faire par Erwann, mot de passe saisi au clavier, jamais en argument) :

```sh
sudo runuser -u kalyos -- bash -c 'cd /srv/kalyos/app && set -a && . /etc/kalyos.env && set +a && read -rsp "Mot de passe : " ADMIN_PASSWORD && echo && export ADMIN_PASSWORD && node admin-create.mjs --email VOTRE@ADRESSE --name Erwann --role owner'
```
