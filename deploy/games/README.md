# Kalyos sur le serveur « games »

Kalyos est le portail du studio : `https://games.unicorn-geological.ts.net` (Funnel Tailscale) ouvre Kalyos, qui
renvoie vers les projets :

| Projet | Adresse | Servi par |
|---|---|---|
| Kalyos (portail) | https://games.unicorn-geological.ts.net | `kalyos.service` (Next.js, 127.0.0.1:3100) |
| Ascendrya (projet 1) | https://ascendrya.com | `idle-rpg.service` (127.0.0.1:8787) via Caddy, ports 80/443 de la Freebox |
| Lumiraw (projet 2) | https://games.unicorn-geological.ts.net:8443 | Caddy (site statique, 127.0.0.1:8790), voir le dépôt Manga `deploy/games/` |
| Ghostline (projet 3) | https://games.unicorn-geological.ts.net:10000 | `ghostline.service` (Node, 127.0.0.1:8792), voir « Ghostline » plus bas |
| Deep Sweep (projet 4) | https://games.unicorn-geological.ts.net:10000/deep-sweep/ | Caddy (site statique, 127.0.0.1:8793), voir « Deep Sweep » plus bas |
| OCTORAIL (projet 5) | https://games.unicorn-geological.ts.net:10000/octorail/ | Caddy (site statique, 127.0.0.1:8794), voir « OCTORAIL » plus bas |
| TUER HIER (projet 6) | https://games.unicorn-geological.ts.net:10000/tuer-hier/ | `tuer-hier.service` (Node, 127.0.0.1:8795), voir « TUER HIER » plus bas |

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

## Ghostline

Jeu de course en 3D (`jeux/ghostline`). Un seul processus Node sans dépendance
sert la page et garde les pseudos, temps et replays dans des fichiers. Il a sa propre adresse, car il ne fonctionne pas dans
un sous-dossier et ne doit pas partager l'origine de l'admin Kalyos :

```
Internet -> Funnel Tailscale (10000), / -> ghostline.service (127.0.0.1:8792)
```

Le Funnel n'accepte que les ports 443, 8443 et 10000 : les trois sont pris. Sur le port 10000, `/deep-sweep` sert à Deep
Sweep, `/octorail` à OCTORAIL et `/tuer-hier` à TUER HIER. Un prochain projet devra passer par un autre sous-dossier du 10000
(même origine que Ghostline pour le navigateur) ou par Caddy et un vrai domaine (comme Ascendrya).

### Installation (une fois)

Après la fusion sur `main` et le premier passage du workflow « Ghostline (serveur games) » :

```sh
cd "$(mktemp -d)" && git clone -q --depth 1 -b main https://github.com/ErwannL/Kalyos && sudo bash Kalyos/deploy/games/ghostline/install.sh
```

Le script crée l'utilisateur et le service, met le jeu en ligne, ouvre le port 10000 du Funnel puis, en dernier, pose la
carte sur l'accueil de Kalyos (`kalyos-card.mjs` : « Projet 3 » encore provisoire devient Ghostline). Relançable sans risque.

### Mise à jour

Le jeu se développe dans son artifact claude.ai (« Ghostline », privé) ; `jeux/ghostline/SOURCE.json` dit quelle version de
l'artifact est ici. Une tâche planifiée de Claude compare les deux et, quand l'artifact a changé, fait tout le chemin :

1. `node deploy/games/ghostline/import.mjs <fichiers de l'artifact> <version de l'artifact> [version du jeu]` remplace
   `jeux/ghostline/public` (sauf `lib/`), branche le mode serveur et refuse ce que le serveur ne saurait pas servir ;
2. essais, PR, CI, puis fusion sur `main` ;
3. `.github/workflows/ghostline-games.yml` rejoue l'installation complète sur une machine jetable (`test-install.sh`) puis
   publie la branche **`ghostline-games`** (réécrite à chaque fois : ne pas y travailler) ;
4. `ghostline-update.timer` la récupère en 5 minutes environ, avec sauvegarde avant et retour à la version précédente si le
   jeu ne répond pas.

`confidentialite.html` et `confidentialite.js` n'existent qu'ici : `import.mjs` les garde et ajoute les liens vers cette page (choix
du pseudo, accueil, réglages). Un joueur y récupère ou efface ses données avec son code (`POST /api/export` et
`/api/supprimer`). Si le jeu enregistre autre chose sur le serveur, mettre cette page à jour.

Une fusion qui ne touche que le jeu ne redéploie pas Kalyos (`paths-ignore` dans `deploy-games.yml`). Une correction du jeu
doit aussi être faite dans l'artifact, sinon la version suivante l'efface. `server.js` n'existe qu'ici : il lit ses circuits
et ses durées dans `public/sim.js`. Les scripts et unités de `deploy/games/ghostline/`, eux, ne changent sur le serveur qu'en
relançant `install.sh`.

### Au quotidien

- `/srv/ghostline/app` : lien vers la version en ligne (`releases/<commit>`, 3 gardées) ; `/srv/ghostline/data` : données ;
  `/srv/ghostline/backups` : sauvegardes (chaque nuit à 4 h et avant chaque mise à jour, 14 gardées).

```sh
journalctl -u ghostline -u ghostline-update -u ghostline-backup            # journaux
sudo /usr/local/sbin/ghostline-update --force                               # forcer une mise à jour
sudo systemctl start ghostline-backup                                       # sauvegarder maintenant
G="sudo -u ghostline env DATA=/srv/ghostline/data node /srv/ghostline/app/server.js"
$G pilotes                                                                  # liste des pseudos
$G nouveau-code PSEUDO && sudo systemctl restart ghostline                  # quelqu'un a perdu son code
$G supprimer PSEUDO && sudo systemctl restart ghostline                     # efface un pseudo et ses temps, sans retour
```

Restaurer une sauvegarde (elle remplace les fichiers du même nom, les pseudos créés depuis restent) :

```sh
sudo systemctl stop ghostline
sudo -u ghostline tar -xzf /srv/ghostline/backups/ghostline-AAAAMMJJ-HHMMSS.tar.gz -C /srv/ghostline/data
sudo systemctl start ghostline
```

Retirer le jeu : masquer la carte dans `/admin/jeux`, puis
`sudo tailscale funnel --https=10000 --set-path / off && sudo systemctl disable --now ghostline ghostline-update.timer ghostline-backup.timer`
(les données restent dans `/srv/ghostline/data`). Ne pas oublier `--set-path /` : sans lui, Tailscale ferme tout le port 10000,
Deep Sweep, OCTORAIL et TUER HIER compris.

## Deep Sweep

Jeu de nettoyage sous-marin en coopération sur le même écran. Son code est dans un autre dépôt
([ErwannL/Deep-Sweep](https://github.com/ErwannL/Deep-Sweep)), rien n'en est copié ici. C'est un site statique : page
d'accueil, zip à télécharger et jeu en ligne (`jouer/`).

```
Internet -> Funnel Tailscale (10000), /deep-sweep -> Caddy 127.0.0.1:8793 (deep-sweep.caddy) -> /srv/deep-sweep/app
```

La progression des joueurs est dans leur navigateur, liée à cette adresse : rien à sauvegarder sur le serveur, mais changer
d'adresse la remettrait à zéro.

### Installation (une fois)

```sh
cd "$(mktemp -d)" && git clone -q --depth 1 -b main https://github.com/ErwannL/Kalyos && sudo bash Kalyos/deploy/games/deep-sweep/install.sh
```

Le script installe `zip` et `unzip` s'ils manquent, crée l'utilisateur `deep-sweep`, ajoute le site à Caddy (configuration
validée avant d'être rechargée, état précédent remis sinon), met le jeu en ligne, ouvre `/deep-sweep` sur le port 10000 puis,
en dernier, pose la carte sur l'accueil de Kalyos. Relançable sans risque. Ne pas utiliser le `site/install.sh` du dépôt du
jeu ici : il installe nginx sur le port 80, déjà pris par Caddy.

### Mise à jour

Pousser sur la branche par défaut de Deep-Sweep suffit. `deep-sweep-update.timer` la vérifie toutes les 5 minutes : si elle a
changé, le serveur lance `site/build.sh` (utilisateur `deep-sweep`, service systemd verrouillé), contrôle le résultat (pages,
scripts, zip), bascule puis vérifie la page à travers Caddy. En cas d'échec, la version en ligne reste ou revient, et le commit
est noté dans `/srv/deep-sweep/failed` (pas réessayé, sauf `--force` ; un nouveau commit repart de zéro).

Les fichiers de `deploy/games/deep-sweep/` ne changent sur le serveur qu'en relançant `install.sh`.
`.github/workflows/deep-sweep-games.yml` rejoue toute l'installation sur une machine jetable (`test-install.sh`) quand ils
changent.

### Au quotidien

`/srv/deep-sweep/app` : lien vers la version en ligne (`releases/<commit>`, 3 gardées).

```sh
journalctl -u deep-sweep-update                                             # journal
sudo systemctl start deep-sweep-update                                      # vérifier tout de suite
sudo /usr/local/sbin/deep-sweep-update --force                              # réessayer une version refusée
```

Retirer le jeu : masquer la carte dans `/admin/jeux`, puis (Ghostline, OCTORAIL et TUER HIER gardent leur adresse) :

```sh
sudo tailscale funnel --https=10000 --set-path /deep-sweep off
sudo systemctl disable --now deep-sweep-update.timer
sudo rm /etc/caddy/sites/deep-sweep.caddy && sudo systemctl reload caddy
```

## OCTORAIL

Aventure ferroviaire pour Windows, seul ou jusqu'à 8. Son code est dans un autre dépôt
([ErwannL/OCTORAIL](https://github.com/ErwannL/OCTORAIL)), rien n'en est copié ici. Le serveur n'héberge que son site de
téléchargement, statique : la page, les images, `LISEZ-MOI.txt`, `version.json` et `OCTORAIL.exe` (80 Mo).

```
Internet -> Funnel Tailscale (10000), /octorail -> Caddy 127.0.0.1:8794 (octorail.caddy) -> /srv/octorail/app
```

Une fois installé, le jeu ne se met pas à jour depuis ce site : l'exe lit lui-même la version publiée sur GitHub et
télécharge la suivante depuis GitHub (`desktop/main.cjs` du dépôt du jeu).

### Installation (une fois)

Il faut 1 Go libre sur `/srv`.

```sh
cd "$(mktemp -d)" && git clone -q --depth 1 -b main https://github.com/ErwannL/Kalyos && sudo bash Kalyos/deploy/games/octorail/install.sh
```

Le script crée l'utilisateur `octorail`, ajoute le site à Caddy (configuration validée avant d'être rechargée, état précédent
remis sinon), met le site en ligne, ouvre `/octorail` sur le port 10000 puis, en dernier, pose la carte sur l'accueil de
Kalyos. Relançable sans risque. Ne pas utiliser le `site/installer.sh` du dépôt du jeu ici : il vise le port 80, déjà pris par
Caddy.

### Mise à jour

Pousser sur la branche par défaut d'OCTORAIL suffit. `octorail-update.timer` la vérifie toutes les 5 minutes et ne télécharge
rien tant qu'elle n'a pas changé. Sinon il récupère `site/` et `release/` du dernier commit (sans l'historique, et sans l'exe
s'il est identique à celui en ligne, qui est alors partagé par lien dur) puis `octorail-render.mjs` fabrique le site comme
`site/serveur.mjs` du jeu, avec des adresses relatives. Aucun code du dépôt du jeu n'est exécuté sur le serveur. Sont
contrôlés : version `x.y.z`, exe Windows de plus de 20 Mo, page sans script ni marqueur `{{…}}`, fichiers appelés par la page
présents, aucun lien symbolique ; puis la page, `version.json` et la taille de l'exe à travers Caddy. En cas d'échec, la
version en ligne reste ou revient, et le commit est noté dans `/srv/octorail/failed` (pas réessayé, sauf `--force` ; un
nouveau commit repart de zéro). Un téléchargement interrompu n'est pas noté : il reprend au passage suivant.

La page servie est `site/page.html` : un changement de `site/serveur.mjs` (nouveau marqueur, nouveau fichier servi) peut
demander d'adapter `octorail-render.mjs`. Les fichiers de `deploy/games/octorail/` ne changent sur le serveur qu'en relançant
`install.sh`. `.github/workflows/octorail-games.yml` rejoue toute l'installation sur une machine jetable (`test-install.sh`)
quand ils changent.

### Au quotidien

`/srv/octorail/app` : lien vers la version en ligne (`releases/<commit>`, 3 gardées).

```sh
journalctl -u octorail-update                                               # journal
sudo systemctl start octorail-update                                        # vérifier tout de suite
sudo /usr/local/sbin/octorail-update --force                                # réessayer une version refusée
curl http://127.0.0.1:8794/octorail/version.json                            # version, taille et empreinte en ligne
```

Retirer le site : masquer la carte dans `/admin/jeux`, puis (Ghostline, Deep Sweep et TUER HIER gardent leur adresse) :

```sh
sudo tailscale funnel --https=10000 --set-path /octorail off
sudo systemctl disable --now octorail-update.timer
sudo rm /etc/caddy/sites/octorail.caddy && sudo systemctl reload caddy
```

## TUER HIER

Action 3D contre la montre, seul ou jusqu'à 8 par salon. Son code est dans un autre dépôt
([ErwannL/tuer-hier](https://github.com/ErwannL/tuer-hier)), rien n'en est copié ici. Un seul processus Node sans dépendance
sert la page (39 Mo de fichiers) et relaie les salons en WebSocket, ou par SSE et POST si le WebSocket est bloqué.

```
Internet -> Funnel Tailscale (10000), /tuer-hier -> tuer-hier.service (127.0.0.1:8795)
```

Le jeu n'enregistre rien sur le serveur : les salons sont en mémoire et disparaissent avec leur dernier joueur. La progression
est dans le navigateur, liée à cette adresse : rien à sauvegarder ici, mais changer d'adresse la remettrait à zéro.

Comme son code arrive tout seul d'un dépôt public, le service est verrouillé : aucun fichier modifiable, aucun droit système,
aucun appel vers Internet ni vers les autres services de la machine, un seul port. Une version du jeu qui voudrait enregistrer
quelque chose ou appeler un autre site demanderait donc de changer `tuer-hier.service`.

### Installation (une fois)

```sh
cd "$(mktemp -d)" && git clone -q --depth 1 -b main https://github.com/ErwannL/Kalyos && sudo bash Kalyos/deploy/games/tuer-hier/install.sh
```

Le script crée l'utilisateur et le service, met le jeu en ligne, ouvre `/tuer-hier` sur le port 10000 puis, en dernier, pose la
carte sur l'accueil de Kalyos (« Projet 6 » encore provisoire devient Tuer Hier). Il ne touche ni à Caddy ni aux autres jeux.
Relançable sans risque, mais le jeu redémarre : les parties en cours sont coupées.

### Mise à jour

Pousser sur le dépôt du jeu suffit. Ses GitHub Actions publient le dossier livré, prêt à servir, sur la branche **`games`**
(réécrite à chaque fois : ne pas y travailler), et `tuer-hier-update.timer` la vérifie toutes les 5 minutes. Si son contenu a
changé :

1. le serveur l'extrait et le contrôle : aucun lien symbolique, page et scripts présents, serveur lisible par Node, aucune
   adresse absolue dans la page ;
2. si quelqu'un est dans un salon, la version attend le passage suivant, une heure au plus (une page oubliée ouverte ne doit
   pas bloquer les mises à jour) ; le solo n'est pas compté, il se joue dans le navigateur ;
3. il bascule, redémarre le jeu, puis vérifie `api/info` et la page servie. En cas d'échec, la version précédente revient et le
   contenu refusé est noté dans `/srv/tuer-hier/failed` (pas réessayé, sauf `--force` ; un nouveau contenu repart de zéro).

**Relais** : tant que le dépôt du jeu ou sa branche `games` n'est pas lisible, le serveur suit la branche `tuer-hier-games` de
Kalyos, qui a le même contenu. Dès que le dépôt du jeu a répondu une fois, il le note dans `/srv/tuer-hier/depot-du-jeu` et ne
revient plus jamais au relais : une panne de GitHub remettrait sinon une vieille version. Une version étant désignée par son
contenu et non par son commit, ce passage ne redémarre rien si les fichiers sont les mêmes. La branche `tuer-hier-games` peut
ensuite être supprimée.

Les fichiers de `deploy/games/tuer-hier/` ne changent sur le serveur qu'en relançant `install.sh`.
`.github/workflows/tuer-hier-games.yml` rejoue toute l'installation avec le vrai jeu sur une machine jetable
(`test-install.sh`) quand ils changent.

### Au quotidien

`/srv/tuer-hier/app` : lien vers la version en ligne (`releases/<arbre git>`, 3 gardées).

```sh
journalctl -u tuer-hier -u tuer-hier-update                                 # journaux
curl http://127.0.0.1:8795/tuer-hier/api/info                               # salons et joueurs en ce moment
sudo systemctl start tuer-hier-update                                       # vérifier tout de suite
sudo /usr/local/sbin/tuer-hier-update --force                               # sans attendre la fin des parties, ou réessayer une version refusée
node deploy/games/tuer-hier/smoke.mjs https://games.unicorn-geological.ts.net:10000/tuer-hier/   # essai complet, ne laisse rien derrière lui
```

Retirer le jeu : masquer la carte dans `/admin/jeux`, puis (Ghostline, Deep Sweep et OCTORAIL gardent leur adresse) :

```sh
sudo tailscale funnel --https=10000 --set-path /tuer-hier off
sudo systemctl disable --now tuer-hier tuer-hier-update.timer
```

Il n'y a rien à garder dans `/srv/tuer-hier`.
