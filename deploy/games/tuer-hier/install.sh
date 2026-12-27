#!/bin/bash
# Installation unique de TUER HIER sur le serveur games, à côté de Ghostline, Deep Sweep et OCTORAIL (voir ../README.md,
# « TUER HIER ») :
#   cd "$(mktemp -d)" && git clone -q --depth 1 -b main https://github.com/ErwannL/Kalyos && sudo bash Kalyos/deploy/games/tuer-hier/install.sh
# Service tuer-hier (Node, 127.0.0.1:8795), mises à jour depuis le dépôt du jeu, adresse publique
# https://games.unicorn-geological.ts.net:10000/tuer-hier/ (Funnel Tailscale), puis carte sur l'accueil de Kalyos.
# Ni Caddy, ni port de la box, ni sauvegarde (le jeu n'enregistre rien) : rien de ce qui tourne déjà n'est modifié.
# Relançable sans risque, mais le jeu redémarre : les parties en cours sont coupées.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
cd /
BASE=/srv/tuer-hier
PORT=8795
LOCAL=http://127.0.0.1:$PORT/tuer-hier
FUNNEL_PORT=10000   # partagé : Ghostline sur « / », Deep Sweep sur /deep-sweep, OCTORAIL sur /octorail, TUER HIER sur /tuer-hier
SITE=https://games.unicorn-geological.ts.net:$FUNNEL_PORT/tuer-hier/
# Adresse commune des jeux en place (../jeux/install.sh) : elle mène déjà ici, Tailscale n'est plus à régler jeu par jeu.
JEUX=non
[ ! -f /etc/caddy/sites/jeux.caddy ] || { JEUX=oui; SITE=https://kalyos.unicorn-geological.ts.net/tuer-hier/; }
KALYOS_DB=/srv/kalyos/data/kalyos.db

die() { echo "install : $1" >&2; exit 1; }
[ "$(id -u)" = 0 ] || die "à lancer avec sudo"
[ -x /usr/bin/node ] || die "/usr/bin/node introuvable"
major=$(/usr/bin/node -p 'process.versions.node.split(".")[0]')
[ "$major" -ge 22 ] || die "Node $major installé : il faut Node 22 ou plus"
for c in git curl tailscale; do command -v "$c" > /dev/null || die "$c introuvable"; done
# Rien d'autre ne doit utiliser le port local ni le chemin public.
if ! systemctl --quiet is-active tuer-hier && (exec 3<> "/dev/tcp/127.0.0.1/$PORT") 2> /dev/null; then
  die "le port $PORT est déjà pris par un autre programme (sudo ss -ltnp | grep $PORT)"
fi
other=$(tailscale serve status --json | /usr/bin/node -e '
  const [port, path, ours] = process.argv.slice(1);
  const s = JSON.parse(require("fs").readFileSync(0, "utf8").trim() || "{}") ?? {};
  const web = Object.entries(s.Web ?? {}).filter(([host]) => host.endsWith(":" + port)).flatMap(([, w]) => Object.entries(w.Handlers ?? {}));
  const used = web.filter(([at, h]) => at.replace(/(.)\/$/, "$1") === path && h.Proxy !== ours);
  if (used.length || (s.TCP?.[port] && !web.length)) console.log(JSON.stringify(used.length ? used : s.TCP[port]));
' "$FUNNEL_PORT" /tuer-hier "$LOCAL")
[ "$JEUX" = oui ] || [ -z "$other" ] || die "$SITE sert déjà à autre chose ($other)"

echo "1/5 Utilisateur et dossiers ($BASE)"
id tuer-hier > /dev/null 2>&1 || useradd --system --user-group --home-dir "$BASE" --shell /usr/sbin/nologin tuer-hier
install -d -o tuer-hier -g tuer-hier -m 750 "$BASE" "$BASE/releases"

echo "2/5 Service et mises à jour"
install -m 755 "$HERE/tuer-hier-update" /usr/local/sbin/
install -m 644 "$HERE"/tuer-hier*.service "$HERE"/tuer-hier*.timer /etc/systemd/system/
systemctl daemon-reload

echo "3/5 Mise en ligne en local (39 Mo de jeu : quelques minutes selon la connexion)"
/usr/local/sbin/tuer-hier-update --force || die "mise en ligne impossible (journalctl -u tuer-hier)"
systemctl enable -q tuer-hier
systemctl enable -q --now tuer-hier-update.timer

echo "4/5 Adresse publique ($SITE)"
# La cible porte aussi le chemin : /tuer-hier sans barre finale arrive tel quel au jeu, qui redirige.
[ "$JEUX" = oui ] || timeout 60 tailscale funnel --bg --https=$FUNNEL_PORT --set-path /tuer-hier "$LOCAL" > /dev/null || die "Tailscale a refusé d'ouvrir $SITE (tailscale funnel status)"
public=non
for _ in $(seq 1 "${TUER_HIER_PUBLIC_TRIES:-20}"); do
  curl -fs -m 10 "${SITE}api/info" 2> /dev/null | grep -q '"jeu":"tuer-hier"' && { public=oui; break; }
  sleep 3
done

echo "5/5 Carte sur l'accueil de Kalyos"
if [ -f "$KALYOS_DB" ]; then
  # Script lu sur l'entrée standard : l'utilisateur kalyos n'a pas accès au dossier temporaire du clone.
  runuser -u kalyos -- /usr/bin/node --disable-warning=ExperimentalWarning --input-type=module - "$KALYOS_DB" tuer-hier < "$HERE/../kalyos-card.mjs"
else
  echo "  $KALYOS_DB absent : ajoute la carte depuis l'admin de Kalyos"
fi

echo
echo "TUER HIER est installé : $SITE"
[ "$public" = oui ] || echo "Attention : l'adresse publique ne répond pas encore depuis ce serveur. Essaie-la depuis ton téléphone dans une minute, puis « tailscale funnel status »."
