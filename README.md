# Ghostline : serveur

Le serveur envoie le jeu aux navigateurs et garde les données : pseudos, 10 meilleurs temps par pilote et par circuit, replays. Les courses et l'entraînement des IA tournent chez les joueurs. Chaque temps reçu est rejoué sur le serveur avant d'entrer au classement.

## Installer

Avec Docker :

    docker compose up -d

Sans Docker, sur Debian, Ubuntu ou une autre distribution avec systemd (Node.js 18 ou plus doit être installé) :

    sudo ./install.sh

Le jeu répond ensuite sur `http://ADRESSE-DU-SERVEUR:8080`. Pour ne plus jamais t'occuper des mises à jour, lis « Mises à jour automatiques ».

## Nom de domaine et HTTPS

Les navigateurs n'autorisent les manettes, et la copie du lien d'un salon, qu'en HTTPS. Fais pointer ton domaine vers le serveur, ouvre les ports 80 et 443, puis choisis une des trois façons.

Les salons entre amis passent par un WebSocket, sur la même adresse que le jeu, chemin `/ws`. Le proxy doit le laisser passer et transmettre l'en-tête `Host` : le serveur refuse (403) une page qui vient d'un autre site.

### Docker

    echo DOMAINE=jeu.exemple.fr > .env
    docker compose --profile https up -d

Caddy obtient et renouvelle le certificat tout seul. Le port 8080 n'est alors ouvert que sur la machine elle-même.

### Caddy, sans Docker

Dans `/etc/caddy/Caddyfile`, puis `sudo systemctl reload caddy` :

    jeu.exemple.fr {
        reverse_proxy 127.0.0.1:8080
    }

Rien d'autre à régler pour les salons. Termine par « Dire au jeu qu'il est derrière un proxy ».

### nginx, sans Docker

Dans `/etc/nginx/sites-available/ghostline` (les deux parties, `map` comprise), puis un lien vers ce fichier dans `sites-enabled` :

    map $http_upgrade $ghostline_connexion { default upgrade; '' ''; }

    server {
        listen 80;
        server_name jeu.exemple.fr;

        location / {
            proxy_pass http://127.0.0.1:8080;
            proxy_http_version 1.1;
            proxy_set_header Host $http_host;
            proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
            proxy_set_header Upgrade $http_upgrade;
            proxy_set_header Connection $ghostline_connexion;
            proxy_read_timeout 120s;
        }
    }

    sudo nginx -t && sudo systemctl reload nginx
    sudo certbot --nginx -d jeu.exemple.fr

La dernière ligne ajoute le certificat et le passage en HTTPS (paquets `certbot` et `python3-certbot-nginx`).

### Tailscale (Serve ou Funnel)

    sudo tailscale serve --bg --https=443 http://127.0.0.1:8080

(`funnel` au lieu de `serve` pour ouvrir le jeu à tout Internet.) Tailscale est un proxy : sans le réglage qui suit, le serveur prend tous les joueurs pour une seule personne, et les limites les bloquent ensemble.

### Dire au jeu qu'il est derrière un proxy

    sudo TRUST_PROXY=1 HOST=127.0.0.1 ./install.sh

`HOST=127.0.0.1` ferme le port 8080 à l'extérieur : sans cela, n'importe qui pourrait contourner le proxy et les limites par adresse. Ces réglages sont gardés aux mises à jour suivantes. N'active pas `TRUST_PROXY` sans proxy. Avec Docker et un proxy à toi, écris plutôt dans `.env`, puis `docker compose up -d` :

    TRUST_PROXY=1
    PORT=127.0.0.1:8080

### Si « Créer un salon » dit que le serveur ne répond pas

Le jeu s'ouvre mais pas les salons : les lignes `Upgrade` et `Connection` manquent dans nginx, ou `Host` n'est pas transmis. Si tous les joueurs reçoivent « Trop de demandes », il manque `TRUST_PROXY=1` : le serveur les prend pour une seule personne.

## Jouer avec des amis

Menu principal, « Jouer avec des amis », « Créer un salon ». Le jeu donne un code de 5 lettres et un lien `https://ton-adresse/?salon=CODE`. De 2 à 8 pilotes, chacun sur son écran, téléphone ou ordinateur. Qui entre en pleine course la regarde, puis court la manche suivante.

- Le serveur relaie l'état de chacun et ne calcule pas la course en direct : les points du salon reposent sur la confiance entre amis. Les temps envoyés au classement restent rejoués et vérifiés.
- Rien n'est écrit sur le disque. Un salon vide disparaît au bout de trois minutes. Si le serveur redémarre, les joueurs présents reviennent seuls dans leur salon, à leur place, et la course en cours continue.
- Une place est gardée deux minutes et demie après une coupure. Si l'hôte part, le plus ancien présent prend la suite.
- Limites : 8 pilotes et 4 Ko d'état par pilote, 45 messages et 24 Ko par seconde et par lien, 20 codes faux par minute et par adresse. En IPv6, une « adresse » est le réseau entier (/64).
- Compte environ 15 à 60 Ko/s envoyés par joueur, selon le nombre de pilotes.

## Réglages (variables d'environnement)

| Nom | Défaut | Rôle |
|---|---|---|
| `PORT` | 8080 | port d'écoute |
| `HOST` | 0.0.0.0 | adresse d'écoute |
| `DATA` | ./data | dossier des données |
| `TRUST_PROXY` | vide | `1` si le serveur est derrière un proxy |
| `SALONS` | 400 | salons ouverts en même temps |
| `LIENS` | 2000 | joueurs connectés aux salons en même temps |
| `LIENS_PAR_IP` | 40 | joueurs connectés depuis une même adresse |
| `PISTES` | 5000 | pistes de joueurs gardées en tout |
| `DISQUE_MO` | 2000 | place maximale des données ; au-delà, les nouveaux temps sont refusés |

`install.sh` retient `PORT`, `HOST` et `TRUST_PROXY`. Pour les autres : `sudo systemctl edit ghostline`, puis `[Service]` et `Environment=SALONS=100`.

## Pseudos

Un pseudo appartient au premier qui le prend. Le jeu affiche alors un code à 8 caractères, qui permet de reprendre le pseudo sur un autre appareil. Le serveur n'en garde qu'une empreinte.

    node server.js pilotes                 liste des pseudos
    node server.js nouveau-code PSEUDO     si quelqu'un a perdu son code
    node server.js supprimer PSEUDO        efface le pseudo et ses temps
    node server.js supprimer-piste CODE    efface une piste de joueur et ses temps

Redémarre le serveur après les trois dernières commandes. Avec Docker : `docker compose exec jeu node server.js pilotes`. Avec l'installation systemd : `sudo -u ghostline env DATA=/var/lib/ghostline node /opt/ghostline/server.js pilotes`.

## Sauvegarder

Copie le dossier des données : volume `donnees` avec Docker, `/var/lib/ghostline` avec systemd.

## Quelle version tourne ?

Le numéro s'affiche en bas de l'accueil du jeu et dans « Copier le rapport de bug ». Côté serveur :

    curl http://127.0.0.1:8080/api/version

Une page restée ouverte pendant une mise à jour le voit en cinq minutes au plus et propose de recharger, dans les menus seulement : jamais en course, ni dans un salon qui joue. Chaque version a ses propres adresses de fichiers (`/v/8.7.0-…/`), donc un cache ne peut pas mélanger deux versions. Ne règle pas ton proxy pour garder la page d'accueil en cache.

## Mises à jour automatiques

À activer une seule fois. Le serveur regarde ensuite un dépôt git toutes les 10 minutes et installe chaque version plus récente. Il faut `git` et `openssh-client` :

    sudo apt install git openssh-client
    sudo ./install.sh --auto git@github.com:COMPTE/DEPOT.git

Remplace COMPTE et DEPOT par les tiens. Le script installe le jeu s'il ne l'est pas encore, puis affiche une clé publique et l'adresse GitHub exacte où la coller :

1. Ouvre `https://github.com/COMPTE/DEPOT/settings/keys/new`.
2. Titre : Ghostline. Colle la clé dans « Key ».
3. Laisse « Allow write access » décoché. Clique sur « Add key ».

C'est tout. Pour un dépôt public, tu peux donner `https://github.com/COMPTE/DEPOT.git` : aucune clé à coller. Pour suivre une autre branche que la principale : `sudo BRANCHE=stable ./install.sh --auto …`.

    sudo ./install.sh --auto etat             état, dernière nouvelle, clé à coller
    sudo systemctl start ghostline-maj        regarder le dépôt tout de suite
    journalctl -u ghostline-maj               journal
    sudo ./install.sh --auto off              arrêter les mises à jour (le jeu continue)

### Ce que le dépôt doit contenir

Le contenu de l'archive `ghostline-serveur.tar.gz`, à la racine ou dans un dossier `serveur/` ou `ghostline/`. `server.js`, `package.json`, `empreintes.json` et `public/` doivent partir ensemble, tels que `build.py` les a faits : `empreintes.json` sert à refuser un envoi incomplet. Le numéro de version est dans `package.json`. Un numéro plus ancien que celui en service est ignoré : pour revenir en arrière par le dépôt, publie l'ancien jeu avec un numéro plus grand.

### Ce qui se passe à chaque nouvelle version

1. Elle est téléchargée en lecture seule, chaque fichier est contrôlé (empreinte, `node --check`).
2. Elle démarre à blanc sur un autre port, avec des données temporaires et un utilisateur sans droits.
3. Si un salon est en course, on attend la fin de la manche, 30 minutes au plus.
4. Les données sont copiées dans `/var/backups/ghostline-DATE.tar.gz` (les cinq dernières copies sont gardées).
5. Les fichiers sont échangés, le jeu redémarre (une à deux secondes) et `/api/version` doit répondre avec la nouvelle version.
6. Sinon l'ancienne version revient toute seule. Une version refusée n'est pas réessayée : on attend l'envoi suivant.

Réseau coupé ou disque plein : rien ne change, nouvel essai 10 minutes plus tard.

### Sécurité

- Qui peut écrire dans le dépôt choisit le code du jeu sur ton serveur. Active la double authentification sur GitHub.
- Rien de ce qui vient du dépôt ne tourne en administrateur. Seuls `server.js`, `package.json` et `public/` sont installés. `install.sh` et `maj.sh` ne se mettent pas à jour seuls : relance `sudo ./install.sh --auto …` depuis une nouvelle archive quand on te le demande.
- Le jeu tourne sous l'utilisateur `ghostline`, qui ne peut écrire que dans `/var/lib/ghostline`, pas dans son propre code. La clé de déploiement appartient à un autre utilisateur, `ghostline-maj`.

### Avec Docker

Même commande, dans le dossier qui contient `docker-compose.yml`, une fois le jeu lancé. L'hôte doit avoir systemd ; Node.js n'y est pas nécessaire :

    cd ~/ghostline
    docker compose up -d --build        (avec « --profile https » si tu as un domaine)
    sudo ./install.sh --auto git@github.com:COMPTE/DEPOT.git --docker

Les étapes sont les mêmes. L'essai à blanc se fait dans un conteneur sans réseau, et seuls `server.js`, `package.json` et `public/` changent dans ce dossier : ton `.env`, le `Dockerfile` et `docker-compose.yml` restent les tiens. Ici le programme de mise à jour pilote Docker, donc il tourne en administrateur.

## Mettre à jour à la main

Les pseudos, codes, temps et replays restent en place, au même format.

Sans Docker, déballe la nouvelle archive où tu veux et relance le script. Il reprend le port et les réglages en place, essaie la version à blanc, copie les données dans `/var/backups/ghostline-DATE.tar.gz`, et remet l'ancienne version si la nouvelle ne répond pas :

    tar xzf ghostline-serveur.tar.gz && cd ghostline
    sudo ./install.sh

Avec Docker, garde le même nom de dossier (`ghostline`) et ton fichier `.env`, sinon Docker crée un volume vide à côté de l'ancien :

    docker compose exec -T jeu tar cz -C /data . > ~/sauvegarde-ghostline.tar.gz
    tar xzf ghostline-serveur.tar.gz && cd ghostline
    docker compose --profile https up -d --build        (sans « --profile https » si tu n'as pas de domaine)

Si tu viens de la version 7 avec ton propre nginx, ajoute la gestion de `/ws` (voir plus haut), sinon tout marche sauf les salons.

Pour revenir en arrière : arrête les mises à jour automatiques, puis réinstalle l'ancienne archive. Pour remettre une copie des données (choisis le fichier avec `ls /var/backups`) :

    sudo systemctl stop ghostline
    sudo tar xzf /var/backups/ghostline-DATE.tar.gz -C /var/lib/ghostline
    sudo systemctl start ghostline

## Si un fichier de données est abîmé

Le serveur démarre quand même et le dit dans son journal. Un fichier de temps abîmé est mis de côté sous le nom `….json.abime`, et les temps encore lisibles sont repris. Un pseudo au fichier abîmé reste réservé : `node server.js nouveau-code PSEUDO` le répare.

## Venir de « Moi contre l'IA »

Le jeu a changé de nom, donc de dossier. Sans Docker, `sudo ./install.sh` arrête l'ancien service et recopie ses données. Avec Docker, passe par une sauvegarde :

    cd ~/moi-contre-ia
    docker compose exec -T jeu tar cz -C /data . > ~/sauvegarde-jeu.tar.gz
    docker compose --profile https down
    [ -f .env ] && cp .env ~/ghostline/
    cd ~/ghostline
    docker compose up -d --build
    docker compose exec -T jeu tar xz -C /data < ~/sauvegarde-jeu.tar.gz
    docker compose restart jeu

L'ancien volume `moi-contre-ia_donnees` reste intact.
