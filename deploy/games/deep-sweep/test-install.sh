#!/bin/bash
# Répétition générale de l'installation sur une machine JETABLE avec systemd et Caddy (runner GitHub Actions) :
#   sudo THROWAWAY=1 bash test-install.sh <base Kalyos migrée et remplie>
# Lance le vrai install.sh avec un vrai Caddy (et un autre site, qui doit toujours répondre), un faux `tailscale` où Ghostline
# est déjà en place et un faux dépôt de jeu, puis vérifie : refus propres, site et en-têtes, carte sur Kalyos, réinstallation,
# mise à jour, versions cassées (l'ancienne reste en ligne), Caddy arrêté, retrait.
set -euo pipefail
[ "${THROWAWAY:-}" = 1 ] || { echo "test-install : machine jetable uniquement (THROWAWAY=1)"; exit 1; }
[ ! -e /srv/deep-sweep ] && [ ! -e /srv/kalyos ] && [ ! -e /etc/caddy/sites ] || { echo "test-install : /srv/deep-sweep, /srv/kalyos ou /etc/caddy/sites existe déjà, arrêt"; exit 1; }
HERE=$(cd "$(dirname "$0")" && pwd)
KALYOS_SEED=$(realpath "${1:?base Kalyos}")
W=$(mktemp -d /srv/essai.XXXXXX)   # pas dans /tmp : le service a le sien (PrivateTmp)
chmod 755 "$W"
JEU=$W/jeu
LOCAL=http://127.0.0.1:8793/deep-sweep
FUNNEL=/run/faux-tailscale.json
CADDY_SITE=/etc/caddy/sites/deep-sweep.caddy
step() { echo; echo "== $*"; }
die() { echo "ÉCHEC : $*"; journalctl -u deep-sweep-update -u caddy -n 40 -o cat --no-pager || true; exit 1; }
neighbour() { [ "$(curl -fs -m 5 http://127.0.0.1:8799/)" = voisin ] || die "l'autre site de Caddy ne répond plus"; }
online() { basename "$(readlink -f /srv/deep-sweep/app)"; }
serves() { [[ $(curl -fs "$LOCAL/jouer/js/jeu.js") == *"$1"* ]] || die "le jeu en ligne n'est pas « $1 »"; }
publish() { git -C "$JEU" add -A; git -C "$JEU" commit -qm "$1"; git -C "$JEU" rev-parse HEAD; }
update() { systemctl start deep-sweep-update 2> /dev/null; }
handlers() { node -p 'const h = JSON.parse(require("fs").readFileSync(process.argv[1])).Web["games.unicorn-geological.ts.net:10000"].Handlers; Object.keys(h).map((k) => k + " " + h[k].Proxy).join(", ")' $FUNNEL; }
card() { runuser -u kalyos -- node --disable-warning=ExperimentalWarning -p 'new (require("node:sqlite").DatabaseSync)(process.argv[1]).prepare("SELECT sort_order || char(32) || name || char(32) || external_url AS c FROM games WHERE slug = ?").get("deep-sweep")?.c' /srv/kalyos/data/kalyos.db; }

step "Décor : Kalyos, faux Tailscale, Caddy avec un autre site, dépôt du jeu"
[ -x /usr/bin/node ] || ln -s "$(command -v node)" /usr/bin/node
useradd --system --user-group --home-dir /srv/kalyos --shell /usr/sbin/nologin kalyos
install -d -o kalyos -g kalyos -m 750 /srv/kalyos /srv/kalyos/data
install -o kalyos -g kalyos -m 640 "$KALYOS_SEED" /srv/kalyos/data/kalyos.db
CARD="$(card | cut -d" " -f1) Deep Sweep https://kalyos.unicorn-geological.ts.net/deep-sweep/"   # la place du catalogue, que la carte provisoire doit garder
runuser -u kalyos -- node --disable-warning=ExperimentalWarning -e '
  new (require("node:sqlite").DatabaseSync)(process.argv[1]).exec("UPDATE games SET slug = \x27projet-4\x27, name = \x27Projet 4\x27, placeholder = 1, external_url = NULL WHERE slug = \x27deep-sweep\x27")' /srv/kalyos/data/kalyos.db
cat > $FUNNEL << 'JSON'
{ "TCP": { "443": { "HTTPS": true }, "8443": { "HTTPS": true }, "10000": { "HTTPS": true } },
  "Web": { "games.unicorn-geological.ts.net:443": { "Handlers": { "/": { "Proxy": "http://127.0.0.1:8780" } } },
           "games.unicorn-geological.ts.net:10000": { "Handlers": { "/": { "Proxy": "http://127.0.0.1:8792" } } } } }
JSON
cat > /usr/local/bin/tailscale << 'STUB'
#!/usr/bin/node
// Faux tailscale : lit et change /run/faux-tailscale.json, refuse toute commande qu'install.sh ou le README n'utilise pas.
const fs = require("fs"), file = "/run/faux-tailscale.json", args = process.argv.slice(2), line = args.join(" ");
const state = JSON.parse(fs.readFileSync(file)), at = state.Web["games.unicorn-geological.ts.net:10000"].Handlers;
if (line === "serve status --json") console.log(JSON.stringify(state));
else if (/^funnel --bg --https=10000 --set-path \S+ http\S+$/.test(line)) at[args[4]] = { Proxy: args[5] };
else if (/^funnel --https=10000 --set-path \S+ off$/.test(line) && at[args[3]]) delete at[args[3]];
else { console.error("faux tailscale : commande inattendue : " + line); process.exit(1); }
fs.writeFileSync(file, JSON.stringify(state));
STUB
chmod 755 /usr/local/bin/tailscale
mkdir /etc/caddy/sites
echo 'import sites/*.caddy' > /etc/caddy/Caddyfile
printf 'http://:8799 {\n\tbind 127.0.0.1\n\trespond voisin\n}\n' > /etc/caddy/sites/voisin.caddy
systemctl restart caddy; neighbour
mkdir -p "$JEU/site" "$JEU/src/js"
echo '<title>Deep Sweep</title><a href="telechargement/@FICHIER@" download>Télécharger</a><a href="jouer/">Jouer</a>' > "$JEU/site/index.html"
echo '<title>Deep Sweep</title><link rel="stylesheet" href="style.css"><script src="js/jeu.js?v=1"></script>' > "$JEU/src/index.html"
echo 'body{margin:0}' > "$JEU/src/style.css"
echo 'const version = "un";' > "$JEU/src/js/jeu.js"
cat > "$JEU/site/build.sh" << 'BUILD'
set -e
cd "$(dirname "$0")"
mkdir -p dist/telechargement && cp -r ../src dist/jouer
(cd ../src && zip -qr ../site/dist/telechargement/jeu.zip .)
sed 's/@FICHIER@/jeu.zip/' index.html > dist/index.html
id -un > dist/qui.txt; if touch /srv/interdit 2> /dev/null; then echo "écrit ailleurs" >> dist/qui.txt; fi
BUILD
git init -q -b une-branche "$JEU"
git -C "$JEU" config user.name essai; git -C "$JEU" config user.email essai@example.invalid
git config --system --add safe.directory '*'
v1=$(publish "Version 1")
mkdir -p /etc/systemd/system/deep-sweep-update.service.d
# Sans limite de démarrages : la répétition en fait plus en une minute que la minuterie en une heure.
printf '[Unit]\nStartLimitIntervalSec=0\n[Service]\nEnvironment=DEEP_SWEEP_REPO=%s\n' "$JEU" > /etc/systemd/system/deep-sweep-update.service.d/essai.conf
export DEEP_SWEEP_REPO=$JEU DEEP_SWEEP_PUBLIC_TRIES=1

step "Chemin public déjà pris, puis Caddyfile sans sites/ : refus, rien d'installé"
tailscale funnel --bg --https=10000 --set-path /deep-sweep/ http://127.0.0.1:9999
bash "$HERE/install.sh" && die "install.sh aurait dû refuser le chemin"
tailscale funnel --https=10000 --set-path /deep-sweep/ off
echo '# import sites/*.caddy' > /etc/caddy/Caddyfile
bash "$HERE/install.sh" && die "install.sh aurait dû refuser le Caddyfile"
echo 'import sites/*.caddy' > /etc/caddy/Caddyfile
[ ! -e /srv/deep-sweep ] && [ ! -e $CADDY_SITE ] || die "install.sh a laissé des fichiers"

step "Configuration Caddy invalide : refus, l'autre site répond toujours"
echo 'http://:8798 { nimporte_quoi }' > /etc/caddy/sites/casse.caddy
bash "$HERE/install.sh" && die "install.sh aurait dû refuser"
[ ! -e $CADDY_SITE ] || die "site laissé dans une configuration invalide"
rm /etc/caddy/sites/casse.caddy; neighbour

step "Installation"
bash "$HERE/install.sh"
[ "$(handlers)" = "/ http://127.0.0.1:8792, /deep-sweep $LOCAL" ] || die "Funnel mal configuré : $(handlers)"
systemctl --quiet is-enabled deep-sweep-update.timer && systemctl --quiet is-active deep-sweep-update.timer || die "minuterie arrêtée"
[ "$(card)" = "$CARD" ] || die "carte Kalyos : $(card)"
[ "$(online)" = "$v1" ] || die "version en ligne : $(online)"
serves un; neighbour
[ "$(curl -fs "$LOCAL/qui.txt")" = deep-sweep ] && [ ! -e /srv/interdit ] || die "build mal isolé : $(curl -fs "$LOCAL/qui.txt")"
ss -ltnH 'sport = :8793' | grep -v '127.0.0.1:8793' && die "écoute sur une autre adresse"

step "Adresses et en-têtes"
get() { curl -s -o /dev/null -w "%{http_code} %{redirect_url}" "http://127.0.0.1:8793$1"; }
[ "$(get /deep-sweep)" = "308 $LOCAL/" ] || die "sans barre finale : $(get /deep-sweep)"
[ "$(get /deep-sweep/jouer)" = "308 $LOCAL/jouer/" ] || die "jouer sans barre finale : $(get /deep-sweep/jouer)"
[ "$(get /deep-sweep/telechargement/jeu.zip)" = "200 " ] || die "zip absent"
[ "$(get /)" = "404 " ] && [ "$(get /deep-sweep/absent)" = "404 " ] || die "404 attendu"
head=$(curl -sI "$LOCAL/jouer/")
for h in "Content-Security-Policy: default-src 'self'" "X-Content-Type-Options: nosniff" "Cache-Control: no-cache" "Content-Type: text/html"; do
  grep -qiF "$h" <<< "$head" || die "en-tête absent : $h"
done

step "Installation relancée : rien ne change ; avec une configuration invalide, l'état précédent revient"
bash "$HERE/install.sh" | tail -3
serves un; neighbour
[ "$(card)" = "$CARD" ] || die "carte Kalyos : $(card)"
echo '# avant' >> $CADDY_SITE
echo 'http://:8798 { nimporte_quoi }' > /etc/caddy/sites/casse.caddy
bash "$HERE/install.sh" && die "install.sh aurait dû refuser"
grep -q '# avant' $CADDY_SITE || die "état précédent non remis"
rm /etc/caddy/sites/casse.caddy
serves un; neighbour

step "Mise à jour, même si la branche par défaut change de nom"
git -C "$JEU" checkout -q -b autre-branche
echo 'const version = "deux";' > "$JEU/src/js/jeu.js"
v2=$(publish "Version 2")
update || die "mise à jour refusée"
[ "$(online)" = "$v2" ] || die "mise à jour non appliquée"
serves deux
[ -z "$(/usr/local/sbin/deep-sweep-update)" ] || die "mise à jour relancée sans changement"

refused() {   # refused <raison attendue> : publie l'état du dépôt, qui doit être refusé, puis revient à la version 2
  local bad; bad=$(publish "Cassée : $1")
  step "Version cassée ($1) : l'ancienne reste en ligne"
  update && die "la version cassée aurait dû être refusée"
  journalctl -u deep-sweep-update -n 15 -o cat --no-pager | grep -F "échec ($1" || die "mauvaise raison"
  grep -qx "$bad" /srv/deep-sweep/failed || die "commit non noté"
  [ "$(online)" = "$v2" ] && [ ! -e "/srv/deep-sweep/releases/$bad" ] && [ ! -e /srv/deep-sweep/work ] || die "version cassée laissée"
  serves deux; neighbour
  update || die "version refusée réessayée"
  git -C "$JEU" rm -rq --cached . && git -C "$JEU" checkout -qf "$v2" -- . && git -C "$JEU" clean -qfd
}
echo 'const version = ;' > "$JEU/src/js/jeu.js"; refused "script illisible"
ln -s /etc/passwd "$JEU/src/fuite.txt"; sed -i 's/cp -r/cp -a/' "$JEU/site/build.sh"; refused "lien symbolique"
echo '@VERSION@' >> "$JEU/site/index.html"; refused "marqueur non remplacé"
rm "$JEU/src/style.css"; refused "style.css, appelé par le jeu, est absent"
echo 'exit 3' >> "$JEU/site/build.sh"; refused "site/build.sh"
# Une version que Caddy ne sert pas comme prévu : la règle ajoutée ici ne se déclenche que si panne.txt existe.
sed -i 's|^\tencode gzip|\t@panne file /panne.txt\n\tredir @panne /panne\n&|' $CADDY_SITE; systemctl reload caddy
echo 'touch dist/panne.txt' >> "$JEU/site/build.sh"; refused "la page servie par Caddy n'est pas la bonne"

step "Caddy arrêté : rien n'est noté, la version passe au tour suivant ; --force avec sudo ; 3 versions gardées"
echo 'const version = "trois";' > "$JEU/src/js/jeu.js"
v3=$(publish "Version 3")
systemctl stop caddy
update && die "mise à jour faite sans Caddy"
systemctl start caddy
grep -qx "$v3" /srv/deep-sweep/failed && die "version refusée à tort"
echo "$v3" >> /srv/deep-sweep/failed
/usr/local/sbin/deep-sweep-update --force
serves trois
[ "$(curl -fs "$LOCAL/qui.txt")" = deep-sweep ] || die "build lancé par $(curl -fs "$LOCAL/qui.txt")"
for n in 4 5; do echo "const version = \"$n\";" > "$JEU/src/js/jeu.js"; publish "Version $n" > /dev/null; update || die "version $n refusée"; done
serves 5; neighbour
[ "$(ls /srv/deep-sweep/releases | wc -l)" = 3 ] || die "versions gardées : $(ls /srv/deep-sweep/releases)"
systemctl list-timers 'deep-sweep-*' --no-pager

step "Retrait (commandes du README) : Ghostline garde son adresse, l'autre site répond"
tailscale funnel --https=10000 --set-path /deep-sweep off
systemctl disable -q --now deep-sweep-update.timer
rm $CADDY_SITE; systemctl reload caddy
[ "$(handlers)" = "/ http://127.0.0.1:8792" ] || die "Funnel : $(handlers)"
curl -s -m 5 -o /dev/null "$LOCAL/" && die "le site répond encore"
neighbour

echo; echo "test-install : tout est bon (${SECONDS} s)."
