#!/bin/sh
# Mise à jour de Ghostline. Installé par install.sh dans /opt/ghostline-maj, lancé toutes les 10 minutes par la minuterie ghostline-maj.
#   maj.sh                regarde le dépôt, et installe s'il y a une version plus récente
#   maj.sh poser DOSSIER  installe la version de ce dossier (utilisé par install.sh)
# Rien de ce qui vient du dépôt ne s'exécute en administrateur : seuls server.js, package.json et public/ sont recopiés,
# essayés par un utilisateur sans droits, puis lancés par le service du jeu.
set -eu
umask 022
APP=/opt/ghostline; NEUF=/opt/ghostline.neuf; AVANT=/opt/ghostline.avant; VERROU=/opt/.ghostline.verrou
DATA=/var/lib/ghostline; UNIT=/etc/systemd/system/ghostline.service
OUTILS=/opt/ghostline-maj; ETAT=/var/lib/ghostline-maj; CONF=/etc/ghostline-maj.conf; COPIES=/var/backups; U=ghostline-maj
PATIENCE=1800   # attente maximale de la fin d'une course en salon (s)
MODE=systemd; DEPOT=''; BRANCHE=''; DOSSIER=''; NODE=''
if [ -f "$CONF" ]; then . "$CONF"; fi
[ "$(id -u)" = 0 ] || { echo "À lancer en administrateur (sudo)."; exit 1; }
if [ "${1:-}" = poser ]; then MODE=systemd; fi
if [ "$MODE" = docker ]; then
  [ -f "$DOSSIER/docker-compose.yml" ] || { echo "docker-compose.yml introuvable dans « $DOSSIER »."; exit 1; }
  APP=$DOSSIER; NEUF=$ETAT/neuf; AVANT=$ETAT/avant; export DOCKER_CONFIG="$ETAT/docker"
fi
[ -n "$NODE" ] || NODE=$(command -v node || true)
ICI=$OUTILS; [ -f "$ICI/sonde.js" ] || ICI=$(cd "$(dirname "$0")" && pwd)
SONDE=$ICI/sonde.js

dire() { echo "$*"; if [ -d "$ETAT" ]; then printf '%s\n' "$*" > "$ETAT/dernier" || true; fi; }
# La même phrase toutes les 10 minutes n'apprend rien : une fois suffit
dire1() { [ "$(cat "$ETAT/dernier" 2>/dev/null || true)" = "$*" ] || dire "$*"; }
vu() { echo "$1" > "$ETAT/vu"; }
sans_droits() { q=$1; shift; (exec setpriv --reuid="$q" --regid="$(id -g "$q")" --init-groups --no-new-privs env -i PATH=/usr/local/bin:/usr/bin:/bin HOME=/nonexistent LANG=C.UTF-8 "$@"); }
compose() { (cd "$DOSSIER" && docker compose "$@"); }
# Sans node sur la machine (Docker), la sonde tourne dans un conteneur
outil() { if [ "$MODE" = docker ]; then compose exec -T jeu node - "$@" < "$SONDE"; else "$NODE" "$SONDE" "$@"; fi; }

reglage() { sed -n "s/^Environment=.*[ =]*\<$1=\([^ ]*\).*/\1/p" "$UNIT" 2>/dev/null | head -n 1; }
adresse() { if [ "$MODE" = docker ]; then echo http://127.0.0.1:8080; return; fi; h=$(reglage HOST); p=$(reglage PORT); case "$h" in ''|0.0.0.0|::) h=127.0.0.1;; *:*) h="[$h]";; esac; echo "http://$h:${p:-8080}"; }
version_de() { sed -n 's/.*"version": *"\([0-9.]*\)".*/\1/p' "$1/package.json" 2>/dev/null | head -n 1; }
empreinte_de() { sed -n 's/.*<html[^>]* data-build="\([A-Za-z0-9._-]*\)".*/\1/p' "$1/public/index.html" 2>/dev/null | head -n 1; }

ESSAI=''; TMP=''
menage() {
  if [ -n "$ESSAI" ]; then kill "$ESSAI" 2>/dev/null || true; fi
  if [ -n "$TMP" ]; then rm -rf "${TMP:?}"; fi
  if [ "$MODE" = docker ]; then docker rm -f ghostline-essai >/dev/null 2>&1 || true; fi
  ESSAI=''; TMP=''
}
trap menage EXIT; trap 'exit 1' INT TERM

# Une coupure de courant entre les deux renommages laisserait le jeu sans fichiers : on remet l'ancienne version
reparer() {
  if [ "$MODE" = systemd ] && [ ! -d "$APP" ] && [ -d "$AVANT" ]; then
    mv "$AVANT" "$APP"; echo "Mise à jour interrompue la dernière fois : version $(version_de "$APP") remise."; systemctl restart ghostline || true
  fi
}

# Recopie ce qui sert au jeu, et rien d'autre. 0 : fait, 1 : version refusée, 2 : problème passager de cette machine
preparer() {
  rm -rf "${NEUF:?}"; mkdir -p "$NEUF" || return 2
  for f in server.js package.json empreintes.json public; do
    if [ ! -e "$1/$f" ] || [ -L "$1/$f" ]; then echo "Il manque $f."; return 1; fi
    cp -RP "$1/$f" "$NEUF/" || return 2
  done
  if [ -n "$(find "$NEUF" ! -type f ! -type d | head -n 1)" ]; then echo "Liens et fichiers spéciaux refusés."; return 1; fi
  chown -R 0:0 "$NEUF" && chmod -R u=rwX,go=rX "$NEUF" || return 2
}

# Fichiers entiers et lisibles, puis démarrage à blanc : autre port, données temporaires, utilisateur sans droits
verifier() {
  build=$(empreinte_de "$NEUF"); if [ "$MODE" = docker ]; then verifier_docker; return; fi
  r=$(sans_droits nobody "$NODE" - fichiers "$NEUF" < "$SONDE") || { echo "Fichiers refusés : ${r:-lecture impossible}"; return 1; }
  TMP=$(mktemp -d /tmp/ghostline-essai.XXXXXX) || return 2
  chmod 755 "$TMP"; mkdir "$TMP/donnees" && chown nobody "$TMP/donnees" || return 2
  port=$("$NODE" "$SONDE" port) || return 2
  # setpriv se remplace par node : ESSAI est bien le numéro du serveur d'essai
  setpriv --reuid=nobody --regid="$(id -g nobody)" --init-groups --no-new-privs env -i PATH=/usr/bin:/bin DATA="$TMP/donnees" PORT="$port" HOST=127.0.0.1 "$NODE" "$NEUF/server.js" > "$TMP/journal" 2>&1 & ESSAI=$!
  bon=1; r=$("$NODE" "$SONDE" attendre "http://127.0.0.1:$port" "$build" 40) || bon=0
  kill "$ESSAI" 2>/dev/null || true; wait "$ESSAI" 2>/dev/null || true; ESSAI=''
  if [ "$bon" = 0 ]; then echo "Essai à blanc raté : $r"; { grep -m 3 "Error\|impossible" "$TMP/journal" || tail -n 3 "$TMP/journal"; } | cut -c1-300; fi
  rm -rf "${TMP:?}"; TMP=''; [ "$bon" = 1 ]
}
verifier_docker() {
  cp "$DOSSIER/Dockerfile" "$NEUF/" || return 2
  docker build -q -t ghostline-essai:maj "$NEUF" >/dev/null || { echo "L'image ne se construit pas."; return 2; }
  docker rm -f ghostline-essai >/dev/null 2>&1 || true
  docker run -d --name ghostline-essai --network none --read-only --cap-drop ALL --security-opt no-new-privileges --tmpfs /data:uid=1000,gid=1000 -v "$NEUF:/neuf:ro" ghostline-essai:maj >/dev/null || { echo "Le conteneur d'essai ne démarre pas."; return 2; }
  r=$(docker exec -i ghostline-essai node - fichiers /neuf < "$SONDE") || { echo "Fichiers refusés : ${r:-le serveur ne tient pas debout}"; docker logs --tail 5 ghostline-essai 2>&1 | cut -c1-300; return 1; }
  r=$(docker exec -i ghostline-essai node - attendre http://127.0.0.1:8080 "$build" 40 < "$SONDE") || { echo "Essai à blanc raté : $r"; docker logs --tail 5 ghostline-essai 2>&1 | cut -c1-300; return 1; }
  docker rm -f ghostline-essai >/dev/null 2>&1 || true
}

# Les cinq dernières copies sont gardées
copier_donnees() {
  if [ "$MODE" = systemd ] && [ ! -d "$DATA/pilotes" ]; then return 0; fi
  mkdir -p "$COPIES" || return 2; f=$COPIES/ghostline-$(date +%Y%m%d-%H%M%S).tar.gz; r=0
  if [ "$MODE" = docker ]; then (umask 077; compose exec -T jeu tar czf - -C /data . > "$f.tmp") || r=$?
  else (umask 077; tar czf "$f.tmp" --exclude='*.tmp' -C "$DATA" .) 2>/dev/null || r=$?; fi
  # 1 : un temps est arrivé pendant la copie, sans gravité ; l'archive est relue en entier
  if [ "$r" -gt 1 ] || ! gzip -t "$f.tmp" 2>/dev/null; then rm -f "$f.tmp"; echo "La copie des données a échoué (disque plein ?)."; return 2; fi
  mv "$f.tmp" "$f"; echo "Copie des données : $f"
  ls -1t "$COPIES"/ghostline-2*.tar.gz | tail -n +6 | while read -r v; do rm -f "$v"; done
}

relancer() { if [ "$MODE" = docker ]; then compose up -d --build --no-deps jeu >/dev/null 2>&1; else systemctl reset-failed ghostline 2>/dev/null || true; systemctl restart ghostline; fi; }
# Met les fichiers de $1 à la place du jeu (dossier renommé, ou recopié à côté de docker-compose.yml)
mettre() {
  if [ "$MODE" = systemd ]; then mv "$1" "$APP"; return; fi
  for f in server.js package.json public; do rm -rf "${DOSSIER:?}/${f:?}"; cp -R "$1/$f" "$DOSSIER/"; done
}
# Attend que la version $1 réponde. Juste après « up », Docker refuse parfois d'entrer dans le conteneur (réponse vide) : on insiste
confirmer() {
  i=0; while :; do
    r=$(outil attendre "$(adresse)" "$1" 60) && return 0
    if [ "$MODE" != docker ] || [ -n "$r" ] || [ "$i" -ge 10 ]; then return 1; fi; i=$((i + 1)); sleep 3
  done
}
# Échange, relance, contrôle que la nouvelle version répond ; sinon, retour à l'ancienne
echanger() {
  build=$(empreinte_de "$NEUF"); nouvelle=$(version_de "$NEUF"); rm -rf "${AVANT:?}"
  if [ "$MODE" = docker ]; then mkdir -p "$AVANT"; for f in server.js package.json public; do cp -R "$DOSSIER/$f" "$AVANT/" || return 2; done
  elif [ -d "$APP" ]; then mv "$APP" "$AVANT" || return 2; fi
  mettre "$NEUF"; r=''
  if relancer && confirmer "$build"; then return 0; fi
  echo "La version $nouvelle est installée mais ne répond pas (${r:-le service ne démarre pas})."
  if [ ! -d "$AVANT" ]; then return 1; fi
  if [ "$MODE" = systemd ]; then rm -rf "${NEUF:?}"; mv "$APP" "$NEUF"; fi
  mettre "$AVANT"; vieille=$(empreinte_de "$APP")
  if relancer && { [ -z "$vieille" ] || confirmer "$vieille"; }; then echo "Retour à la version $(version_de "$APP") : le jeu tourne."
  else echo "ATTENTION : la version $(version_de "$APP") a été remise mais ne répond pas. Regarde le journal du jeu."; fi
  return 1
}

# Une course entre amis n'est pas coupée : on attend la fin de la manche, une demi-heure au plus
attendre_salons() {
  t=0
  while [ "$t" -lt "$PATIENCE" ]; do
    n=$(outil etat "$(adresse)" 2>/dev/null) && n=${n##* } || n=0
    case "$n" in ''|*[!0-9]*) n=0;; esac
    if [ "$n" = 0 ]; then return 0; fi
    if [ "$t" = 0 ]; then echo "$n salon(s) en course : j'attends la fin de la manche, $((PATIENCE / 60)) minutes au plus."; fi
    sleep 5; t=$((t + 5))
  done
  echo "Toujours en course après $((PATIENCE / 60)) minutes : je n'attends plus. Les joueurs seront reconnectés tout seuls."
}

# 0 : installée, 1 : version refusée, 2 : problème passager de cette machine
poser() {
  k=0; preparer "$1" || k=$?
  if [ "$k" = 0 ]; then verifier || k=$?; fi
  if [ "$k" = 0 ] && [ "${2:-}" = salons ]; then attendre_salons; fi
  if [ "$k" = 0 ]; then copier_donnees || k=$?; fi
  if [ "$k" = 0 ]; then echanger || k=$?; fi
  rm -rf "${NEUF:?}"; return "$k"
}

git_maj() {
  sans_droits "$U" GIT_TERMINAL_PROMPT=0 GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null GIT_SSH_COMMAND="ssh -F /dev/null -i $ETAT/cle/cle -o IdentitiesOnly=yes -o BatchMode=yes -o ConnectTimeout=20 -o UserKnownHostsFile=$ETAT/cle/hotes -o GlobalKnownHostsFile=$OUTILS/hotes -o StrictHostKeyChecking=accept-new" \
    timeout 180 git --git-dir="$ETAT/depot" "$@"
}
contient() { git_maj cat-file -e "$commit:$1" 2>/dev/null; }

chercher() {
  if [ -z "$DEPOT" ]; then echo "Aucun dépôt réglé : sudo ./install.sh --auto ADRESSE"; exit 1; fi
  E=$ETAT/erreur; quelle=${BRANCHE:+refs/heads/$BRANCHE}; quelle=${quelle:-HEAD}
  if ! refs=$(git_maj ls-remote -- "$DEPOT" "$quelle" 2>"$E"); then
    if grep -q 'Permission denied\|Repository not found\|not appear to be a git' "$E"; then dire1 "La clé est refusée, ou le dépôt n'existe pas : $DEPOT. Affiche la clé à coller avec : sudo ./install.sh --auto etat"
    else dire1 "Dépôt injoignable, nouvel essai dans 10 minutes : $(grep -v '^$' "$E" | head -n 1 | cut -c1-160)"; fi; return 0
  fi
  commit=$(echo "$refs" | head -n 1 | cut -f 1)
  case "$commit" in '') ou=''; if [ -n "$BRANCHE" ]; then ou=", ou n'a pas de branche $BRANCHE"; fi; dire1 "Le dépôt est vide$ou : rien à installer."; return 0;; *[!0-9a-f]*) dire1 "Réponse illisible du dépôt."; return 0;; esac
  if [ "$commit" = "$(cat "$ETAT/vu" 2>/dev/null || true)" ]; then return 0; fi
  git_maj fetch -q --depth 1 --no-tags --no-recurse-submodules -- "$DEPOT" "$quelle" 2>"$E" || { dire1 "Téléchargement interrompu, nouvel essai dans 10 minutes : $(head -n 1 "$E" | cut -c1-160)"; return 0; }
  commit=$(git_maj rev-parse FETCH_HEAD); court=$(echo "$commit" | cut -c1-8)
  # le jeu est à la racine du dépôt, ou dans serveur/ ou ghostline/
  base=non; for d in '' serveur/ ghostline/; do if contient "${d}server.js" && contient "${d}public/index.html" && contient "${d}package.json"; then base=$d; break; fi; done
  if [ "$base" = non ]; then vu "$commit"; dire "Envoi $court : pas de jeu dedans (server.js, package.json et public/ introuvables)."; return 0; fi
  set -- "${base}server.js" "${base}package.json" "${base}public"; if contient "${base}empreintes.json"; then set -- "$@" "${base}empreintes.json"; fi
  poids=$(git_maj ls-tree -r -l "$commit" -- "$@" | awk '{s += $4} END {print int(s / 1e6)}')
  if [ "$poids" -gt 200 ]; then vu "$commit"; dire "Envoi $court : $poids Mo, c'est trop."; return 0; fi
  R=$ETAT/recu; rm -rf "${R:?}"; install -d -o "$U" -m 755 "$R"
  git_maj --work-tree="$R" -c core.autocrlf=false checkout -q -f "$commit" -- "$@" 2>"$E" || { dire1 "Extraction impossible (disque plein ?) : $(head -n 1 "$E" | cut -c1-160)"; return 0; }
  la=$R/$base; nv=$(version_de "$la"); av=$(version_de "$APP"); sert=$(empreinte_de "$APP")
  if [ "$MODE" = docker ] && s=$(outil etat "$(adresse)" 2>/dev/null); then av=$(echo "$s" | cut -d' ' -f1); sert=$(echo "$s" | cut -d' ' -f2); fi
  c=$(compare "$nv" "${av:-0.0.0}") || { vu "$commit"; dire "Envoi $court : numéro de version illisible."; return 0; }
  if [ "$c" = -1 ]; then vu "$commit"; dire "Envoi $court : version $nv, plus ancienne que la $av en service. Ignorée."; return 0; fi
  if [ "$c" = 0 ] && [ "$(empreinte_de "$la")" = "$sert" ]; then vu "$commit"; dire "À jour : version $av."; return 0; fi
  echo "Version $nv trouvée (envoi $court), la $av est en service."; k=0; poser "$la" salons || k=$?
  case $k in
    0) vu "$commit"; dire "Version $nv installée.";;
    1) vu "$commit"; dire "Version $nv refusée, la $av reste en service. J'attends un nouvel envoi.";;
    *) dire "Installation remise à plus tard, nouvel essai dans 10 minutes.";;
  esac
}
# -1, 0 ou 1 : $1 plus ancienne, égale ou plus récente que $2
compare() {
  case "$1" in *[!0-9.]*|'') return 1;; esac
  awk -v a="$1" -v b="$2" 'BEGIN { if (split(a, A, ".") != 3 || split(b, B, ".") != 3) exit 1; for (i = 1; i <= 3; i++) { if (A[i] == "") exit 1; if (A[i] + 0 != B[i] + 0) { print (A[i] + 0 > B[i] + 0 ? 1 : -1); exit } } print 0 }'
}

exec 9>"$VERROU"; flock -n 9 || { echo "Une mise à jour est déjà en cours."; exit 3; }
case "${1:-}" in
  '') reparer; chercher;;
  poser) reparer; poser "$2";;
  *) echo "Usage : maj.sh [poser DOSSIER]"; exit 1;;
esac
