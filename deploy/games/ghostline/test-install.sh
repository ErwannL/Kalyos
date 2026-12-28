#!/bin/bash
# Répétition générale de l'installation sur une machine JETABLE avec systemd (runner GitHub Actions) :
#   sudo THROWAWAY=1 bash test-install.sh <base Kalyos migrée et remplie>
# Lance le vrai install.sh avec un faux `tailscale`, joue un tour par l'API, puis vérifie : carte sur Kalyos, relance après un
# plantage, réinstallation, mise à jour, version cassée (retour arrière), sauvegarde et restauration.
set -euo pipefail
[ "${THROWAWAY:-}" = 1 ] || { echo "test-install : machine jetable uniquement (THROWAWAY=1)"; exit 1; }
[ ! -e /srv/ghostline ] && [ ! -e /srv/kalyos ] || { echo "test-install : /srv/ghostline ou /srv/kalyos existe déjà, arrêt"; exit 1; }
HERE=$(cd "$(dirname "$0")" && pwd)
GAME=$(cd "$HERE/../../../jeux/ghostline" && pwd)
KALYOS_SEED=$(realpath "${1:?base Kalyos}")
W=$(mktemp -d)
chmod 755 "$W"
LOCAL=http://127.0.0.1:8792
step() { echo; echo "== $*"; }
die() { echo "ÉCHEC : $*"; journalctl -u ghostline -n 30 --no-pager || true; exit 1; }
pilots() { runuser -u ghostline -- env DATA=/srv/ghostline/data /usr/bin/node /srv/ghostline/app/server.js pilotes; }
times() { curl -fs "$LOCAL/api/board?track=stade" | node -p 'JSON.parse(require("fs").readFileSync(0, "utf8")).times.length'; }
wait_up() { for _ in $(seq 1 20); do curl -fs "$LOCAL/api/info" > /dev/null && return 0; sleep 0.5; done; die "le jeu ne répond pas"; }
card() { runuser -u kalyos -- node --disable-warning=ExperimentalWarning -p 'new (require("node:sqlite").DatabaseSync)(process.argv[1]).prepare("SELECT sort_order || char(32) || name || char(32) || external_url AS c FROM games WHERE slug = ?").get("ghostline")?.c' /srv/kalyos/data/kalyos.db; }

step "Décor : Kalyos, faux Tailscale, dépôt local"
[ -x /usr/bin/node ] || ln -s "$(command -v node)" /usr/bin/node
useradd --system --user-group --home-dir /srv/kalyos --shell /usr/sbin/nologin kalyos
install -d -o kalyos -g kalyos -m 750 /srv/kalyos /srv/kalyos/data
install -o kalyos -g kalyos -m 640 "$KALYOS_SEED" /srv/kalyos/data/kalyos.db
CARD="$(card | cut -d" " -f1) Ghostline https://kalyos.unicorn-geological.ts.net/ghostline/"   # la place du catalogue, que la carte provisoire doit garder
runuser -u kalyos -- node --disable-warning=ExperimentalWarning -e '
  new (require("node:sqlite").DatabaseSync)(process.argv[1]).exec("UPDATE games SET slug = \x27projet-3\x27, name = \x27Projet 3\x27, placeholder = 1, external_url = NULL WHERE slug = \x27ghostline\x27")' /srv/kalyos/data/kalyos.db
cat > /usr/local/bin/tailscale << 'STUB'
#!/bin/bash
# Faux tailscale : 443, 8443 et /deep-sweep du port 10000 déjà pris (comme sur games), « / » du 10000 ouvert par install.sh.
S=/tmp/faux-tailscale-10000
H=games.unicorn-geological.ts.net
if [ "$*" = "serve status --json" ]; then
  root=""; [ -f "$S" ] && root=",\"/\":{\"Proxy\":\"$(cat "$S")\"}"
  echo "{\"TCP\":{\"443\":{\"HTTPS\":true},\"8443\":{\"HTTPS\":true}},\"Web\":{\"$H:443\":{\"Handlers\":{\"/\":{\"Proxy\":\"http://127.0.0.1:8780\"}}},\"$H:10000\":{\"Handlers\":{\"/deep-sweep\":{\"Proxy\":\"http://127.0.0.1:8793/deep-sweep\"}$root}}}}"
elif [ "$1 $2 $3" = "funnel --bg --https=10000" ] && [ $# = 4 ]; then echo "$4" > "$S"
else echo "faux tailscale : commande inattendue : $*" >&2; exit 1; fi
STUB
chmod 755 /usr/local/bin/tailscale
git config --system --add safe.directory '*'
GITHUB_SHA=essai-1 bash "$HERE/bundle.sh" "$W/repo"
export GHOSTLINE_REPO=$W/repo GHOSTLINE_PUBLIC_TRIES=1

# La minuterie de mise à jour reste active mais ne se déclenche pas pendant l'essai : démarrée plus de 4 minutes après le
# début de la machine, elle partirait aussitôt et remplacerait la version essayée par celle déjà publiée sur GitHub.
install -d /etc/systemd/system/ghostline-update.timer.d
printf '[Timer]\nOnBootSec=\nOnActiveSec=1d\n' > /etc/systemd/system/ghostline-update.timer.d/essai.conf

step "Port public déjà pris par autre chose : refus, rien d'installé"
echo http://127.0.0.1:9999 > /tmp/faux-tailscale-10000
bash "$HERE/install.sh" && die "install.sh aurait dû refuser"
[ ! -e /srv/ghostline ] || die "install.sh a laissé des fichiers"
rm /tmp/faux-tailscale-10000

step "Installation"
bash "$HERE/install.sh"
[ "$(cat /tmp/faux-tailscale-10000)" = "$LOCAL" ] || die "Funnel mal configuré"
systemctl --quiet is-enabled ghostline ghostline-update.timer ghostline-backup.timer || die "unités non activées"
systemctl --quiet is-active ghostline-update.timer ghostline-backup.timer || die "minuteries arrêtées"
[ "$(card)" = "$CARD" ] || die "carte Kalyos : $(card)"
node "$HERE/smoke.mjs" "$LOCAL" "$GAME" "Pilote Un"
[ "$(times)" = 1 ] || die "temps absent"

step "Écoute en local seulement, données illisibles pour les autres"
ss -ltnH 'sport = :8792' | grep -q '127.0.0.1:8792' || die "écoute sur une autre adresse"
runuser -u kalyos -- ls /srv/ghostline/data 2> /dev/null && die "données lisibles par kalyos"

step "Plantage : systemd relance le jeu, le temps est gardé"
systemctl kill -s KILL ghostline
sleep 6; wait_up
[ "$(times)" = 1 ] || die "temps perdu"

step "Installation relancée : rien de perdu"
bash "$HERE/install.sh" | tail -4
wait_up; [ "$(times)" = 1 ] || die "temps perdu"

step "Mise à jour"
sed -i 's/"version": "[^"]*"/"version": "9.9.9-essai"/' "$W/repo/package.json"
git -C "$W/repo" commit -qam "Version 2"
v2=$(git -C "$W/repo" rev-parse HEAD)
/usr/local/sbin/ghostline-update
[ "$(basename "$(readlink -f /srv/ghostline/app)")" = "$v2" ] || die "mise à jour non appliquée"
[ "$(times)" = 1 ] || die "temps perdu"
[ -z "$(/usr/local/sbin/ghostline-update)" ] || die "mise à jour relancée sans changement"

step "Version cassée : retour à la précédente"
echo 'process.exit(1);' > "$W/repo/server.js"
git -C "$W/repo" commit -qam "Version cassée"
/usr/local/sbin/ghostline-update && die "la version cassée aurait dû être refusée"
wait_up; [ "$(basename "$(readlink -f /srv/ghostline/app)")" = "$v2" ] || die "pas de retour arrière"
[ "$(times)" = 1 ] || die "temps perdu"
/usr/local/sbin/ghostline-update || die "version refusée réessayée"

step "Sauvegarde de nuit, perte des données, restauration (commandes du README)"
sleep 1; systemctl start ghostline-backup.service
last=$(ls -1t /srv/ghostline/backups/ghostline-*.tar.gz | head -1)
systemctl stop ghostline; rm -rf /srv/ghostline/data/pilotes /srv/ghostline/data/temps; systemctl start ghostline; wait_up
[ "$(times)" = 0 ] || die "données encore là"
systemctl stop ghostline
runuser -u ghostline -- tar -xzf "$last" -C /srv/ghostline/data
systemctl start ghostline; wait_up
[ "$(times)" = 1 ] || die "restauration ratée"
pilots | grep -q "Pilote Un" || die "pseudo absent"

echo; systemctl list-timers 'ghostline-*' --no-pager
echo; echo "test-install : tout est bon."
