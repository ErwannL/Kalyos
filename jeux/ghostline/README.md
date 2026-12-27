# Ghostline : serveur

Le serveur envoie le jeu aux navigateurs et garde les données : pseudos, 10 meilleurs temps par pilote et par circuit, replays. Les courses et l'entraînement des IA tournent chez les joueurs. Chaque temps reçu est rejoué sur le serveur avant d'entrer au classement, avec la qualité de son départ (`d`, de -1 à 2). Sur les circuits de drift au score, le « temps » gardé est une clé, 1000 − points / 1000 (`Sim.cleDe`) : le plus petit gagne partout.

## Installer

Avec Docker :

    docker compose up -d

Sans Docker, sur Debian, Ubuntu ou une autre distribution avec systemd (Node.js 18 ou plus doit être installé) :

    sudo ./install.sh

Le jeu répond ensuite sur `http://ADRESSE-DU-SERVEUR:8080`.

## Nom de domaine et HTTPS

Les navigateurs n'autorisent les manettes qu'en HTTPS. Fais pointer ton domaine vers le serveur, ouvre les ports 80 et 443, puis :

    DOMAINE=jeu.exemple.fr docker compose --profile https up -d

Caddy obtient et renouvelle le certificat tout seul. Avec un autre proxy (nginx par exemple), redirige vers le port 8080, laisse passer les WebSocket de `/ws` et règle `TRUST_PROXY=1`. Dans ce cas, bloque le port 8080 depuis l'extérieur.

## Réglages (variables d'environnement)

| Nom | Défaut | Rôle |
|---|---|---|
| `PORT` | 8080 | port d'écoute |
| `HOST` | 0.0.0.0 | adresse d'écoute |
| `DATA` | ./data | dossier des données |
| `TRUST_PROXY` | vide | `1` si le serveur est derrière un proxy |

## Jouer en direct entre amis

Un joueur crée un salon et donne son code à 5 lettres, ou le lien `?salon=CODE`. De 2 à 8 pilotes courent alors ensemble, chacun sur son écran. L'hôte choisit le mode : course, élimination, chat et souris ou relais en équipe (`public/modes.js` : les règles tournent dans les pages, l'hôte tranche, le serveur n'y participe pas). Les pages se parlent par le WebSocket `/ws` (`public/reseau.js` côté jeu, « salons » dans `server.js`) : le serveur ne fait que passer l'état de chacun aux autres et n'écrit rien sur le disque. Une place reste gardée 45 secondes après une coupure ; si le serveur redémarre, les pages recréent le salon toutes seules. Au plus 100 salons et 300 liens à la fois, dont 24 par adresse.

## Pseudos

Un pseudo appartient au premier qui le prend. Le jeu affiche alors un code à 8 caractères, qui permet de reprendre le pseudo sur un autre appareil. Le serveur n'en garde qu'une empreinte.

    node server.js pilotes                 liste des pseudos
    node server.js nouveau-code PSEUDO     si quelqu'un a perdu son code
    node server.js supprimer PSEUDO        efface le pseudo et ses temps
    node server.js pistes                  liste des pistes dessinées par les joueurs, avec leur code
    node server.js retirer-piste CODE      retire une piste et tous ses temps

Chaque joueur peut aussi récupérer ou effacer ses données lui-même, avec son code, sur la page `confidentialite.html` du jeu. Les IA entraînées chez lui restent au classement, sans son nom ; ses pistes aussi, si d'autres ont couru dessus.

Redémarre le serveur après `nouveau-code`, `supprimer` et `retirer-piste`. Avec Docker : `docker compose exec jeu node server.js pilotes`. Avec l'installation systemd : `sudo -u ghostline env DATA=/var/lib/ghostline node /opt/ghostline/server.js pilotes`.

## Pistes des joueurs et ligue

Un joueur publie une piste avec un tour terminé dessus : le serveur vérifie le tracé (`public/pistes.js`) et rejoue ce tour avant de l'accepter. Une piste publiée ne change plus. Au plus 100 pistes par pilote et 3000 en tout ; la page montre les 60 dernières.

La ligue de la semaine (`public/ligue.js`) repart chaque lundi à minuit, heure de Paris. Le serveur recalcule les divisions à la première demande de la semaine et garde les tours de la semaine en cours et des 4 précédentes.

## Sauvegarder

Copie le dossier des données : volume `donnees` avec Docker, `/var/lib/ghostline` avec systemd.

## Mettre à jour

Remplace les fichiers par la nouvelle version, puis relance `docker compose up -d --build` ou `sudo ./install.sh`. Les données restent en place.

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
