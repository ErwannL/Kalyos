#!/bin/sh
# Installe le jeu comme service systemd. Relancer ce script met à jour sans toucher aux données.
#   sudo ./install.sh                             installe ou met à jour avec les fichiers de ce dossier
#   sudo ./install.sh --auto ADRESSE [--docker]   mises à jour automatiques depuis un dépôt git (git@github.com:COMPTE/DEPOT.git)
#   sudo ./install.sh --auto etat | off           état et clé à coller, ou arrêt
set -eu
APP=/opt/ghostline; DATA=/var/lib/ghostline; U=ghostline; UNIT=/etc/systemd/system/ghostline.service
MAJ=ghostline-maj; OUTILS=/opt/ghostline-maj; ETAT=/var/lib/ghostline-maj; CONF=/etc/ghostline-maj.conf
AUTO=''; MODE=systemd
case "${1:-}" in
  '') ;;
  --auto) AUTO="${2:-etat}"; case "${3:-}" in '') ;; --docker) MODE=docker;; *) echo "Usage : sudo ./install.sh [--auto ADRESSE [--docker] | --auto etat | --auto off]"; exit 1;; esac;;
  *) echo "Usage : sudo ./install.sh [--auto ADRESSE [--docker] | --auto etat | --auto off]"; exit 1;;
esac
BRANCHE="${BRANCHE:-}"
if [ -n "$AUTO" ] && [ "$AUTO" != off ] && [ "$AUTO" != etat ]; then
  bon=oui; case "$AUTO" in *[!A-Za-z0-9._/~:@-]*|*..*) bon=non;; esac
  echo "$AUTO" | grep -Eqx '(git@[A-Za-z0-9.-]+:|ssh://[A-Za-z0-9._@:-]+/|https://[A-Za-z0-9._:-]+/|/)[A-Za-z0-9._/~-]+' || bon=non
  [ $bon = oui ] || { echo "Adresse de dépôt illisible. Exemple : git@github.com:COMPTE/DEPOT.git"; exit 1; }
  case "$BRANCHE" in -*|*..*|*[!A-Za-z0-9._/-]*) echo "Nom de branche illisible."; exit 1;; esac
fi
[ "$(id -u)" = 0 ] || { echo "Lance ce script avec sudo."; exit 1; }
command -v systemctl >/dev/null || { echo "systemd est absent : utilise Docker, ou lance « node server.js »."; exit 1; }
cd "$(dirname "$0")"

# ---------- mises à jour automatiques ----------
cle() {
  [ -f "$ETAT/cle/cle.pub" ] || return 0
  echo; echo "Clé publique, à coller une seule fois :"; echo; cat "$ETAT/cle/cle.pub"; echo
  case "$DEPOT" in
    git@github.com:*|ssh://git@github.com/*) d=${DEPOT#git@github.com:}; d=${d#ssh://git@github.com/}; d=${d%.git}
      echo "Adresse exacte : https://github.com/$d/settings/keys/new"
      echo "Titre : Ghostline. Colle la clé dans « Key ». Laisse « Allow write access » décoché, puis « Add key ».";;
    *) echo "Ajoute-la en lecture seule au dépôt $DEPOT.";;
  esac
}
etat() {
  DEPOT=''; BRANCHE=''; [ -f "$CONF" ] || { echo "Mises à jour automatiques : jamais activées. sudo ./install.sh --auto git@github.com:COMPTE/DEPOT.git"; return 0; }
  . "$CONF"; if systemctl --quiet is-active $MAJ.timer; then echo "Mises à jour automatiques : actives, toutes les 10 minutes."; else echo "Mises à jour automatiques : arrêtées."; fi
  echo "Dépôt : $DEPOT${BRANCHE:+ (branche $BRANCHE)}"; echo "Dernière nouvelle : $(cat "$ETAT/dernier" 2>/dev/null || echo aucune)"; echo "Journal : journalctl -u $MAJ"
}
activer() {
  DEPOT=$AUTO
  for p in git ssh-keygen setpriv flock timeout; do command -v $p >/dev/null || { echo "Il manque « $p ». Debian et Ubuntu : apt install git openssh-client util-linux"; exit 1; }; done
  id $MAJ >/dev/null 2>&1 || useradd --system --home-dir "$ETAT" --shell /usr/sbin/nologin $MAJ
  # Le programme de mise à jour appartient à l'administrateur ; il ne se remplace pas tout seul
  install -d -m 755 "$OUTILS" "$ETAT"; install -m 755 maj.sh "$OUTILS/maj.sh"; install -m 644 sonde.js "$OUTILS/sonde.js"
  # Clé de GitHub, publiée par GitHub (empreinte SHA256:+DiY3wvvV6TuJJhbpZisF/zLDA0zPMSvHdkr4UvCOqU) : personne ne peut se faire passer pour lui
  echo 'github.com ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOMqqnkVzrm0SdG6UOoqKLsabgH5C9okWi0dh2l9GKJl' > "$OUTILS/hotes"; chmod 644 "$OUTILS/hotes"
  install -d -m 700 -o $MAJ -g "$(id -g $MAJ)" "$ETAT/cle" "$ETAT/depot"
  # Une clé de déploiement ne sert que pour un dépôt : autre dépôt, autre clé
  avant=$( [ ! -f "$CONF" ] || (DEPOT=''; . "$CONF"; echo "$DEPOT") ); if [ -n "$avant" ] && [ "$avant" != "$DEPOT" ]; then rm -f "$ETAT/cle/cle" "$ETAT/cle/cle.pub"; fi
  sous() { setpriv --reuid=$MAJ --regid="$(id -g $MAJ)" --init-groups env -i PATH=/usr/local/bin:/usr/bin:/bin HOME=/nonexistent GIT_CONFIG_NOSYSTEM=1 "$@"; }
  [ -f "$ETAT/cle/cle" ] || sous ssh-keygen -q -t ed25519 -N '' -C "ghostline (lecture seule)" -f "$ETAT/cle/cle"
  [ -f "$ETAT/depot/HEAD" ] || sous git init -q --bare "$ETAT/depot"
  rm -f "$ETAT/vu" "$ETAT/dernier"
  { echo "# Écrit par install.sh --auto"; echo "MODE='$MODE'"; echo "DEPOT='$DEPOT'"; echo "BRANCHE='$BRANCHE'"; if [ $MODE = docker ]; then echo "DOSSIER='$PWD'"; else echo "NODE='$NODE'"; fi; } > "$CONF.tmp"; chmod 644 "$CONF.tmp"; mv "$CONF.tmp" "$CONF"
  if [ $MODE = docker ]; then ECRIT="$PWD"; install -d -m 700 "$ETAT/docker"; else ECRIT=/opt; fi; mkdir -p /var/backups
  cat > /etc/systemd/system/$MAJ.service <<FIN
[Unit]
Description=Mise à jour de Ghostline
Wants=network-online.target
After=network-online.target
StartLimitIntervalSec=0

[Service]
Type=oneshot
ExecStart=/bin/sh $OUTILS/maj.sh
TimeoutStartSec=55min
Nice=10
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=read-only
PrivateTmp=true
ProtectKernelTunables=true
ProtectKernelModules=true
ReadWritePaths=/opt $ETAT /var/backups "$ECRIT"
FIN
  cat > /etc/systemd/system/$MAJ.timer <<FIN
[Unit]
Description=Mise à jour de Ghostline, toutes les 10 minutes

[Timer]
OnActiveSec=10min
OnBootSec=3min
OnUnitInactiveSec=10min
RandomizedDelaySec=30

[Install]
WantedBy=timers.target
FIN
  systemctl daemon-reload; systemctl enable $MAJ.timer >/dev/null 2>&1; systemctl restart $MAJ.timer
  echo; echo "Premier essai..."; if systemctl start $MAJ.service; then :; else echo "L'essai a échoué : journalctl -u $MAJ"; fi
  etat; case "$DEPOT" in git@*|ssh://*) case "$(cat "$ETAT/dernier" 2>/dev/null)" in "À jour"*|"Version "*|"Envoi "*|"Le dépôt est vide"*) ;; *) cle; echo; echo "Ensuite, rien d'autre à faire : la première mise à jour arrive dans les 10 minutes.";; esac;; esac
}
case "$AUTO" in
  off) systemctl disable --now $MAJ.timer >/dev/null 2>&1 || true; systemctl stop $MAJ.service >/dev/null 2>&1 || true; echo "Mises à jour automatiques arrêtées. Le jeu continue de tourner."; exit 0;;
  etat) etat; if [ -f "$CONF" ]; then . "$CONF"; case "$DEPOT" in git@*|ssh://*) cle;; esac; fi; exit 0;;
esac
if [ $MODE = docker ]; then
  [ -f docker-compose.yml ] && command -v docker >/dev/null || { echo "Lance cette commande dans le dossier du jeu, avec Docker installé."; exit 1; }
  case "$PWD" in *[!A-Za-z0-9._/-]*) echo "Le chemin de ce dossier contient un espace ou un signe spécial : déplace-le."; exit 1;; esac
  [ -n "$(docker compose ps -q jeu 2>/dev/null)" ] || { echo "Le jeu ne tourne pas encore : docker compose up -d --build"; exit 1; }
  activer; exit 0
fi

# ---------- installation ----------
# Réglages : ceux donnés maintenant, sinon ceux de l'installation en place, sinon les valeurs par défaut
ancien() { [ -f "$UNIT" ] && sed -n "s/^Environment=.*[ =]*\<$1=\([^ ]*\).*/\1/p" "$UNIT" | head -n 1 || true; }
PORT="${PORT:-$(ancien PORT)}"; PORT="${PORT:-8080}"
TRUST_PROXY="${TRUST_PROXY-$(ancien TRUST_PROXY)}"; HOST="${HOST:-$(ancien HOST)}"; HOST="${HOST:-0.0.0.0}"
NODE="$(command -v node || true)"
[ -n "$NODE" ] || { echo "Node.js est absent. Debian et Ubuntu : apt install nodejs"; exit 1; }
[ "$("$NODE" -p 'parseInt(process.versions.node)')" -ge 18 ] || { echo "Node.js 18 ou plus est nécessaire (ici : $("$NODE" -v))."; exit 1; }
case "$(readlink -f "$NODE")" in /root/*|/home/*) echo "Node.js est installé dans un dossier personnel ($NODE) : le service ne peut pas le lire. Installe le paquet du système : apt install nodejs"; exit 1;; esac
[ -f empreintes.json ] && [ -f maj.sh ] && [ -f public/index.html ] || { echo "Fichiers manquants : déballe l'archive complète et lance install.sh depuis son dossier."; exit 1; }
version() { sed -n 's/.*"version": *"\([0-9.]*\)".*/\1/p' "$1/package.json" 2>/dev/null | head -n 1; }
# « --auto » ne touche pas à un jeu déjà installé dans cette version ou une plus récente
if [ -n "$AUTO" ] && systemctl --quiet is-active ghostline && [ "$(printf '%s\n' "$(version .)" "$(version "$APP")" | sort -V | tail -n 1)" = "$(version "$APP")" ]; then
  echo "Ghostline $(version "$APP") est déjà en place."; activer; exit 0
fi
id "$U" >/dev/null 2>&1 || useradd --system --home-dir "$DATA" --shell /usr/sbin/nologin "$U"
# Le jeu s'appelait « Moi contre l'IA » : on reprend les données de l'ancien service, sans les effacer.
OLD=moi-contre-ia
if [ -d "/var/lib/$OLD" ] && [ ! -e "$DATA" ]; then
  systemctl disable --now "$OLD" >/dev/null 2>&1 || true
  rm -rf "$DATA.tmp"; cp -a "/var/lib/$OLD" "$DATA.tmp"; mv "$DATA.tmp" "$DATA"
  echo "Pseudos et temps repris depuis /var/lib/$OLD (l'ancien dossier est gardé)."
fi
mkdir -p "$DATA"; chown -R "$U:$U" "$DATA"; chmod 750 "$DATA"
if [ -d "$APP" ]; then chown -R root:root "$APP"; fi   # le jeu ne peut pas modifier son propre code
cat > "$UNIT" <<FIN
[Unit]
Description=Ghostline
After=network.target
StartLimitIntervalSec=0

[Service]
User=$U
Environment=DATA=$DATA PORT=$PORT HOST=$HOST TRUST_PROXY=$TRUST_PROXY
ExecStart=$NODE $APP/server.js
Restart=always
RestartSec=2
LimitNOFILE=65536
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
PrivateDevices=true
ProtectKernelTunables=true
ProtectKernelModules=true
ProtectControlGroups=true
RestrictSUIDSGID=true
RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX
CapabilityBoundingSet=
UMask=0027
ReadWritePaths=$DATA

[Install]
WantedBy=multi-user.target
FIN
systemctl daemon-reload
systemctl enable ghostline >/dev/null 2>&1
sh ./maj.sh poser . || { echo "La version de ce dossier n'est pas en service. Journal : journalctl -u ghostline"; exit 1; }
echo "Ghostline $("$NODE" -p "require('$APP/package.json').version") tourne sur le port $PORT. Journal : journalctl -u ghostline -f"
if [ -n "$AUTO" ]; then activer; fi
