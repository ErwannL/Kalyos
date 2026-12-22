#!/bin/sh
# Installe le jeu comme service systemd. Relancer ce script met à jour sans toucher aux données.
set -eu
APP=/opt/ghostline; DATA=/var/lib/ghostline; U=ghostline; PORT="${PORT:-8080}"
[ "$(id -u)" = 0 ] || { echo "Lance ce script avec sudo."; exit 1; }
command -v systemctl >/dev/null || { echo "systemd est absent : utilise Docker, ou lance « node server.js »."; exit 1; }
NODE="$(command -v node || true)"
[ -n "$NODE" ] || { echo "Node.js est absent. Debian et Ubuntu : apt install nodejs"; exit 1; }
[ "$("$NODE" -p 'parseInt(process.versions.node)')" -ge 18 ] || { echo "Node.js 18 ou plus est nécessaire (ici : $("$NODE" -v))."; exit 1; }
cd "$(dirname "$0")"
id "$U" >/dev/null 2>&1 || useradd --system --home-dir "$DATA" --shell /usr/sbin/nologin "$U"
# Le jeu s'appelait « Moi contre l'IA » : on reprend les données de l'ancien service, sans les effacer.
OLD=moi-contre-ia
if [ -d "/var/lib/$OLD" ] && [ ! -e "$DATA" ]; then
  systemctl disable --now "$OLD" >/dev/null 2>&1 || true
  rm -rf "$DATA.tmp"; cp -a "/var/lib/$OLD" "$DATA.tmp"; mv "$DATA.tmp" "$DATA"
  echo "Pseudos et temps repris depuis /var/lib/$OLD (l'ancien dossier est gardé)."
fi
mkdir -p "$APP" "$DATA"
rm -rf "$APP/public"
cp -r server.js package.json public "$APP/"
chown -R root:root "$APP"; chmod -R a+rX "$APP"
chown -R "$U:$U" "$DATA"; chmod 750 "$DATA"
cat > /etc/systemd/system/ghostline.service <<UNIT
[Unit]
Description=Ghostline
After=network.target

[Service]
User=$U
Environment=DATA=$DATA PORT=$PORT TRUST_PROXY=${TRUST_PROXY:-}
ExecStart=$NODE $APP/server.js
Restart=always
RestartSec=2
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
ReadWritePaths=$DATA

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable ghostline >/dev/null
systemctl restart ghostline
sleep 1
systemctl --quiet is-active ghostline || { echo "Le service n'a pas démarré : journalctl -u ghostline"; exit 1; }
echo "Le jeu tourne sur le port $PORT. Journal : journalctl -u ghostline -f"
