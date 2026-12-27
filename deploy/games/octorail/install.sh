#!/bin/bash
# Installation unique du site d'OCTORAIL sur le serveur games, à côté de Ghostline et Deep Sweep (voir ../README.md,
# « OCTORAIL ») :
#   cd "$(mktemp -d)" && git clone -q --depth 1 -b main https://github.com/ErwannL/Kalyos && sudo bash Kalyos/deploy/games/octorail/install.sh
# Site statique servi par le Caddy déjà en place (127.0.0.1:8794), mises à jour depuis le dépôt du jeu, adresse publique
# https://games.unicorn-geological.ts.net:10000/octorail/ (Funnel Tailscale), puis carte sur l'accueil de Kalyos.
# Caddy sert aussi Ascendrya et Lumiraw : il est rechargé, jamais redémarré, et seulement si sa configuration est valide.
# Relançable sans risque. Ne pas utiliser le site/installer.sh du jeu ici : il vise le port 80, déjà pris par Caddy.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
cd /
BASE=/srv/octorail
PORT=8794
LOCAL=http://127.0.0.1:$PORT/octorail
FUNNEL_PORT=10000   # partagé : Ghostline sur « / », Deep Sweep sur /deep-sweep, OCTORAIL sur /octorail, TUER HIER sur /tuer-hier
SITE=https://games.unicorn-geological.ts.net:$FUNNEL_PORT/octorail/
# Adresse commune des jeux en place (../jeux/install.sh) : elle mène déjà ici, Tailscale n'est plus à régler jeu par jeu.
JEUX=non
[ ! -f /etc/caddy/sites/jeux.caddy ] || { JEUX=oui; SITE=https://kalyos.unicorn-geological.ts.net/octorail/; }
TITLE='<title>OCTORAIL'
CADDYFILE=/etc/caddy/Caddyfile
CADDY_SITE=/etc/caddy/sites/octorail.caddy
KALYOS_DB=/srv/kalyos/data/kalyos.db

die() { echo "install : $1" >&2; exit 1; }
[ "$(id -u)" = 0 ] || die "à lancer avec sudo"
[ -x /usr/bin/node ] || die "/usr/bin/node introuvable"
major=$(/usr/bin/node -p 'process.versions.node.split(".")[0]')
[ "$major" -ge 22 ] || die "Node $major installé : il faut Node 22 ou plus"
for c in git curl caddy tailscale; do command -v "$c" > /dev/null || die "$c introuvable"; done
[[ $(git clone -h 2>&1 || true) == *filter* ]] || die "git trop ancien : « git clone --filter » est nécessaire"
# Trois versions de l'exe (80 Mo) et le téléchargement de la suivante, sans remplir le disque.
[ "$(df -Pk /srv | awk 'NR == 2 { print $4 }')" -ge 1048576 ] || die "moins de 1 Go libre sur /srv (df -h /srv)"
systemctl --quiet is-active caddy || die "Caddy est arrêté (systemctl status caddy)"
grep -qE '^\s*import\s+(/etc/caddy/)?sites/\*(\.caddy)?\s*$' "$CADDYFILE" || die "$CADDYFILE n'importe pas sites/*.caddy"
# Rien d'autre ne doit utiliser le port local ni le chemin public.
if [ ! -f "$CADDY_SITE" ] && (exec 3<> "/dev/tcp/127.0.0.1/$PORT") 2> /dev/null; then
  die "le port $PORT est déjà pris par un autre programme (sudo ss -ltnp | grep $PORT)"
fi
other=$(tailscale serve status --json | /usr/bin/node -e '
  const [port, path, ours] = process.argv.slice(1);
  const s = JSON.parse(require("fs").readFileSync(0, "utf8").trim() || "{}") ?? {};
  const web = Object.entries(s.Web ?? {}).filter(([host]) => host.endsWith(":" + port)).flatMap(([, w]) => Object.entries(w.Handlers ?? {}));
  const used = web.filter(([at, h]) => at.replace(/(.)\/$/, "$1") === path && h.Proxy !== ours);
  if (used.length || (s.TCP?.[port] && !web.length)) console.log(JSON.stringify(used.length ? used : s.TCP[port]));
' "$FUNNEL_PORT" /octorail "$LOCAL")
[ "$JEUX" = oui ] || [ -z "$other" ] || die "$SITE sert déjà à autre chose ($other)"

echo "1/5 Utilisateur, dossiers ($BASE) et mises à jour"
id octorail > /dev/null 2>&1 || useradd --system --user-group --home-dir "$BASE" --shell /usr/sbin/nologin octorail
install -d -o octorail -g octorail -m 755 "$BASE" "$BASE/releases"   # lisible par Caddy
install -m 755 "$HERE/octorail-update" /usr/local/sbin/
install -m 644 "$HERE/octorail-render.mjs" /usr/local/sbin/
install -m 644 "$HERE"/octorail-update.service "$HERE"/octorail-update.timer /etc/systemd/system/
systemctl daemon-reload

echo "2/5 Site dans Caddy ($CADDY_SITE)"
# Validé avec l'utilisateur de Caddy : en root, « validate » créerait des journaux que Caddy ne pourrait plus ouvrir.
caddy_user=$(systemctl show -p User --value caddy)
caddy_user=${caddy_user:-root}
before=$(mktemp -d)
[ ! -f "$CADDY_SITE" ] || cp "$CADDY_SITE" "$before/"
restore() { if [ -f "$before/octorail.caddy" ]; then install -m 644 "$before/octorail.caddy" "$CADDY_SITE"; else rm -f "$CADDY_SITE"; fi; }
trap restore EXIT
install -m 644 "$HERE/octorail.caddy" "$CADDY_SITE"
out=$(runuser -u "$caddy_user" -- env HOME="$(getent passwd "$caddy_user" | cut -d: -f6)" caddy validate --config "$CADDYFILE" 2>&1) \
  || { tail -n 2 <<< "$out" >&2; die "configuration Caddy refusée : état précédent remis, Caddy n'a pas été touché"; }
systemctl reload caddy || { restore; systemctl reload caddy || true; die "Caddy n'a pas pu charger le site : état précédent remis (journalctl -u caddy -n 20)"; }
trap - EXIT
rm -r "$before"

echo "3/5 Mise en ligne en local (l'exe pèse 80 Mo : quelques minutes selon la connexion)"
rm -f "$BASE/failed"   # relancer l'installation, c'est aussi réessayer une version refusée
systemctl start octorail-update || { journalctl -u octorail-update -n 15 -o cat --no-pager; die "mise en ligne impossible"; }
[[ $(curl -fs -m 10 "$LOCAL/") == *"$TITLE"* ]] || die "$LOCAL/ ne répond pas"
systemctl enable -q --now octorail-update.timer

echo "4/5 Adresse publique ($SITE)"
# La cible porte aussi le chemin : /octorail sans barre finale arrive tel quel à Caddy, qui redirige.
[ "$JEUX" = oui ] || timeout 60 tailscale funnel --bg --https=$FUNNEL_PORT --set-path /octorail "$LOCAL" > /dev/null || die "Tailscale a refusé d'ouvrir $SITE (tailscale funnel status)"
public=non
for _ in $(seq 1 "${OCTORAIL_PUBLIC_TRIES:-20}"); do
  [[ $(curl -fs -m 10 "$SITE") == *"$TITLE"* ]] && { public=oui; break; }
  sleep 3
done

echo "5/5 Carte sur l'accueil de Kalyos"
if [ -f "$KALYOS_DB" ]; then
  # Script lu sur l'entrée standard : l'utilisateur kalyos n'a pas accès au dossier temporaire du clone.
  runuser -u kalyos -- /usr/bin/node --disable-warning=ExperimentalWarning --input-type=module - "$KALYOS_DB" octorail < "$HERE/../kalyos-card.mjs"
else
  echo "  $KALYOS_DB absent : ajoute la carte depuis l'admin de Kalyos"
fi

echo
echo "OCTORAIL est installé : $SITE"
[ "$public" = oui ] || echo "Attention : l'adresse publique ne répond pas encore depuis ce serveur. Essaie-la depuis ton téléphone dans une minute, puis « tailscale funnel status »."
