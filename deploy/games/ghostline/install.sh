#!/bin/bash
# Installation unique de Ghostline sur le serveur games, à côté de Kalyos (voir ../README.md, « Ghostline ») :
#   cd "$(mktemp -d)" && git clone -q --depth 1 -b main https://github.com/ErwannL/Kalyos && sudo bash Kalyos/deploy/games/ghostline/install.sh
# Service ghostline (Node, 127.0.0.1:8792), mises à jour depuis la branche ghostline-games, sauvegarde chaque nuit, adresse
# publique https://games.unicorn-geological.ts.net:10000 (Funnel Tailscale), puis carte sur l'accueil de Kalyos.
# Ni Docker, ni nouveau Caddy, ni port de la box : rien de ce qui tourne déjà n'est modifié. Relançable sans risque.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
cd /
BASE=/srv/ghostline
PORT=8792
FUNNEL_PORT=10000   # le Funnel n'accepte que 443 (Kalyos), 8443 (Lumiraw) et 10000
SITE=https://games.unicorn-geological.ts.net:$FUNNEL_PORT
# Adresse commune des jeux en place (../jeux/install.sh) : elle mène déjà ici, Tailscale n'est plus à régler jeu par jeu.
JEUX=non
[ ! -f /etc/caddy/sites/jeux.caddy ] || { JEUX=oui; SITE=https://kalyos.unicorn-geological.ts.net/ghostline; }
KALYOS_DB=/srv/kalyos/data/kalyos.db

die() { echo "install : $1" >&2; exit 1; }
[ "$(id -u)" = 0 ] || die "à lancer avec sudo"
[ -x /usr/bin/node ] || die "/usr/bin/node introuvable"
major=$(/usr/bin/node -p 'process.versions.node.split(".")[0]')
[ "$major" -ge 22 ] || die "Node $major installé : il faut Node 22 ou plus"
for c in git curl tailscale; do command -v "$c" > /dev/null || die "$c introuvable"; done
# Rien d'autre ne doit utiliser le port local ni le port public.
if ! systemctl --quiet is-active ghostline && (exec 3<> "/dev/tcp/127.0.0.1/$PORT") 2> /dev/null; then
  die "le port $PORT est déjà pris par un autre programme (sudo ss -ltnp | grep $PORT)"
fi
other=$(tailscale serve status --json | /usr/bin/node -e '
  const [port, ours] = process.argv.slice(1);
  const s = JSON.parse(require("fs").readFileSync(0, "utf8").trim() || "{}") ?? {};
  const web = Object.entries(s.Web ?? {}).filter(([host]) => host.endsWith(":" + port)).map(([, w]) => w.Handlers ?? {});
  const root = web.map((h) => h["/"]).filter(Boolean); // les sous-dossiers servent à Deep Sweep
  const used = root.some((h) => h.Proxy !== ours) || (s.TCP?.[port] && !web.length);
  if (used) console.log(JSON.stringify(root.length ? root : s.TCP[port]));
' "$FUNNEL_PORT" "http://127.0.0.1:$PORT")
[ "$JEUX" = oui ] || [ -z "$other" ] || die "le port public $FUNNEL_PORT sert déjà à autre chose ($other)"

echo "1/5 Utilisateur et dossiers ($BASE)"
id ghostline > /dev/null 2>&1 || useradd --system --user-group --home-dir "$BASE" --shell /usr/sbin/nologin ghostline
install -d -o ghostline -g ghostline -m 750 "$BASE" "$BASE/releases" "$BASE/data" "$BASE/backups"

echo "2/5 Service, mises à jour et sauvegarde"
install -m 755 "$HERE/ghostline-update" "$HERE/ghostline-backup" /usr/local/sbin/
install -m 644 "$HERE"/ghostline*.service "$HERE"/ghostline*.timer /etc/systemd/system/
systemctl daemon-reload
systemctl enable -q ghostline ghostline-update.timer ghostline-backup.timer

echo "3/5 Mise en ligne en local (branche ghostline-games)"
/usr/local/sbin/ghostline-update --force
systemctl start ghostline-update.timer ghostline-backup.timer

echo "4/5 Adresse publique ($SITE)"
[ "$JEUX" = oui ] || timeout 60 tailscale funnel --bg --https=$FUNNEL_PORT "http://127.0.0.1:$PORT" > /dev/null || die "Tailscale a refusé d'ouvrir le port $FUNNEL_PORT (tailscale funnel status)"
public=non
for _ in $(seq 1 "${GHOSTLINE_PUBLIC_TRIES:-20}"); do
  curl -fs -m 10 "$SITE/api/info" 2> /dev/null | grep -q '"ok":true' && { public=oui; break; }
  sleep 3
done

echo "5/5 Carte sur l'accueil de Kalyos"
if [ -f "$KALYOS_DB" ]; then
  # Script lu sur l'entrée standard : l'utilisateur kalyos n'a pas accès au dossier temporaire du clone.
  runuser -u kalyos -- /usr/bin/node --disable-warning=ExperimentalWarning --input-type=module - "$KALYOS_DB" ghostline < "$HERE/../kalyos-card.mjs"
else
  echo "  $KALYOS_DB absent : ajoute la carte depuis l'admin de Kalyos"
fi

echo
echo "Ghostline est installé : $SITE"
[ "$public" = oui ] || echo "Attention : l'adresse publique ne répond pas encore depuis ce serveur. Essaie-la depuis ton téléphone dans une minute, puis « tailscale funnel status »."
