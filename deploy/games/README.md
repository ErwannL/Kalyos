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

## Fichiers sur le serveur

- `/srv/kalyos/app` : lien vers la release en ligne (`/srv/kalyos/releases/<commit>`, les 3 dernières sont gardées).
- `/srv/kalyos/data` : base SQLite (`kalyos.db`), médias (`uploads/`), archives de crash (`crash-reports/`).
- `/etc/kalyos.env` (`640 root:kalyos`) : variables (voir `.env.example`). Au minimum :
  `DATABASE_URL=file:/srv/kalyos/data/kalyos.db`, `UPLOAD_DIR=/srv/kalyos/data/uploads`,
  `CRASH_UPLOAD_DIR=/srv/kalyos/data/crash-reports`, `SITE_URL=https://games.unicorn-geological.ts.net`.
- `/etc/caddy/sites/kalyos-funnel.caddy` : ce dossier, importé par `/etc/caddy/Caddyfile` (`import sites/*.caddy`).
- npm : `/opt/npm` (tarball officiel npm 11), lanceurs `/usr/local/bin/npm` et `npx` (Ubuntu ne fournit que `node`).

## Mise à jour

**À chaque push sur `main`** : le webhook GitHub du dépôt (Settings → Webhooks, événement push, URL
`https://games.unicorn-geological.ts.net/api/hooks/kalyos`) appelle `kalyos-hook.mjs` (127.0.0.1:9002), qui vérifie
la signature HMAC avec le secret de `/etc/kalyos-hook.env` (`640 root:kalyos`, jamais committé), ne retient que `main`
et écrit `/var/lib/kalyos/deploy.trigger` ; `kalyos-update.path` lance alors la mise à jour. Compter 5 à 8 minutes
(npm ci + build sur le Celeron). En secours, `kalyos-update.timer` vérifie toutes les 15 minutes.

`/usr/local/sbin/kalyos-update` : si `main` a changé, clone, `npm ci`,
`npm run build`, `db:migrate`, bascule du lien, redémarrage, vérification de `/`, retour arrière si échec (commit noté
dans `/srv/kalyos/failed`). Verrou partagé avec Lumiraw (`/run/lock/games-build.lock`) : un seul build à la fois.

```sh
sudo systemctl start kalyos-update      # forcer une vérification
sudo /usr/local/sbin/kalyos-update --force
journalctl -u kalyos-hook -u kalyos-update -u kalyos
```

## Installation (une fois)

```sh
sudo useradd --system --home-dir /srv/kalyos --create-home --shell /usr/sbin/nologin kalyos
sudo install -d -o kalyos -g kalyos /srv/kalyos/releases /srv/kalyos/data
sudo install -m 755 kalyos-update /usr/local/sbin/
sudo install -m 644 kalyos.service kalyos-update.service kalyos-update.timer /etc/systemd/system/
sudo install -d /etc/caddy/sites && sudo install -m 644 kalyos-funnel.caddy /etc/caddy/sites/
# /etc/kalyos.env (640 root:kalyos), puis :
sudo systemctl daemon-reload && sudo /usr/local/sbin/kalyos-update --force
sudo runuser -u kalyos -- bash -c 'cd /srv/kalyos/app && set -a && . /etc/kalyos.env && set +a && npm run db:seed'
sudo systemctl enable --now kalyos kalyos-update.timer && sudo systemctl reload caddy
sudo tailscale funnel --bg --set-path / http://127.0.0.1:8780
# Webhook : secret aléatoire dans /etc/kalyos-hook.env (KALYOS_HOOK_SECRET, KALYOS_HOOK_TRIGGER=/var/lib/kalyos/deploy.trigger,
# KALYOS_HOOK_PORT=9002, KALYOS_HOOK_BRANCH=main ; 640 root:kalyos), même secret dans le webhook GitHub.
sudo install -d -o kalyos -g kalyos -m 750 /var/lib/kalyos && sudo -u kalyos touch /var/lib/kalyos/deploy.trigger
sudo install -m 755 kalyos-hook.mjs /usr/local/sbin/ && sudo install -m 644 kalyos-hook.service kalyos-update.path /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now kalyos-hook kalyos-update.path
sudo tailscale funnel --bg --set-path /api/hooks/kalyos http://127.0.0.1:9002
```

Compte admin (à faire par Erwann, mot de passe jamais en argument) :
`sudo runuser -u kalyos -- bash -c 'cd /srv/kalyos/app && set -a && . /etc/kalyos.env && set +a && read -rsp "Mot de passe : " ADMIN_PASSWORD && export ADMIN_PASSWORD && npm run admin:create -- --email … --name … --role owner'`
