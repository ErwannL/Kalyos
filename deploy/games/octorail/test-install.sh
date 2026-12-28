#!/bin/bash
# Répétition générale de l'installation sur une machine JETABLE avec systemd et Caddy (runner GitHub Actions) :
#   sudo THROWAWAY=1 bash test-install.sh <base Kalyos migrée et remplie>
# Lance le vrai install.sh avec un vrai Caddy (et un autre site, qui doit toujours répondre), un faux `tailscale` où Ghostline
# et Deep Sweep sont déjà en place et un faux dépôt de jeu avec un petit faux exe, puis vérifie : refus propres, site et
# en-têtes, reprise de téléchargement, carte sur Kalyos, réinstallation, mise à jour, exe partagé s'il n'a pas changé,
# versions cassées (l'ancienne reste en ligne), Caddy arrêté, retrait.
set -euo pipefail
[ "${THROWAWAY:-}" = 1 ] || { echo "test-install : machine jetable uniquement (THROWAWAY=1)"; exit 1; }
[ ! -e /srv/octorail ] && [ ! -e /srv/kalyos ] && [ ! -e /etc/caddy/sites ] || { echo "test-install : /srv/octorail, /srv/kalyos ou /etc/caddy/sites existe déjà, arrêt"; exit 1; }
HERE=$(cd "$(dirname "$0")" && pwd)
KALYOS_SEED=$(realpath "${1:?base Kalyos}")
W=$(mktemp -d /srv/essai.XXXXXX)   # pas dans /tmp : le service a le sien (PrivateTmp)
chmod 755 "$W"
JEU=$W/jeu
LOCAL=http://127.0.0.1:8794/octorail
FUNNEL=/run/faux-tailscale.json
CADDY_SITE=/etc/caddy/sites/octorail.caddy
APP=/srv/octorail/app
step() { echo; echo "== $*"; }
die() { echo "ÉCHEC : $*"; journalctl -u octorail-update -u caddy -n 40 -o cat --no-pager || true; exit 1; }
neighbour() { [ "$(curl -fs -m 5 http://127.0.0.1:8799/)" = voisin ] || die "l'autre site de Caddy ne répond plus"; }
online() { basename "$(readlink -f $APP)"; }
inode() { stat -c %i "$APP/OCTORAIL.exe"; }
serves() { [[ $(curl -fs "$LOCAL/") == *"texte $1."* ]] || die "la page en ligne n'est pas « $1 »"; }
publish() { git -C "$JEU" add -A; git -C "$JEU" commit -qm "$1"; git -C "$JEU" rev-parse HEAD; }
update() { systemctl start octorail-update 2> /dev/null; }
fake_exe() { { printf 'MZ'; head -c "${1:-2000000}" /dev/urandom; } > "$JEU/release/OCTORAIL.exe"; }
page() {   # page <texte> : même forme que site/page.html du jeu, adresses absolues
  cat > "$JEU/site/page.html" << HTML
<!doctype html><title>OCTORAIL — Télécharger le jeu</title>
<link rel="icon" href="/icone.png"><style>header { background: url(/img/western.jpg) }</style>
<header><a href="/OCTORAIL.exe" download>Télécharger</a> <a href="/LISEZ-MOI.txt">guide</a> <a href="/">accueil</a></header>
<img src="/img/western.jpg" alt=""><p>texte $1.</p><p>Version {{version}}, {{taille}} Mo. {{sha256}}</p>
HTML
}
handlers() { node -p 'const h = JSON.parse(require("fs").readFileSync(process.argv[1])).Web["games.unicorn-geological.ts.net:10000"].Handlers; Object.keys(h).map((k) => k + " " + h[k].Proxy).join(", ")' $FUNNEL; }
OTHERS="/ http://127.0.0.1:8792, /deep-sweep http://127.0.0.1:8793/deep-sweep"
card() { runuser -u kalyos -- node --disable-warning=ExperimentalWarning -p 'new (require("node:sqlite").DatabaseSync)(process.argv[1]).prepare("SELECT sort_order || char(32) || name || char(32) || external_url AS c FROM games WHERE slug = ?").get("octorail")?.c' /srv/kalyos/data/kalyos.db; }

step "Décor : Kalyos, faux Tailscale, Caddy avec un autre site, dépôt du jeu"
[ -x /usr/bin/node ] || ln -s "$(command -v node)" /usr/bin/node
useradd --system --user-group --home-dir /srv/kalyos --shell /usr/sbin/nologin kalyos
install -d -o kalyos -g kalyos -m 750 /srv/kalyos /srv/kalyos/data
install -o kalyos -g kalyos -m 640 "$KALYOS_SEED" /srv/kalyos/data/kalyos.db
CARD="$(card | cut -d" " -f1) Octorail https://kalyos.unicorn-geological.ts.net/octorail/"   # la place du catalogue, que la carte provisoire doit garder
runuser -u kalyos -- node --disable-warning=ExperimentalWarning -e '
  new (require("node:sqlite").DatabaseSync)(process.argv[1]).exec("UPDATE games SET slug = \x27projet-5\x27, name = \x27Projet 5\x27, placeholder = 1, external_url = NULL WHERE slug = \x27octorail\x27")' /srv/kalyos/data/kalyos.db
cat > $FUNNEL << 'JSON'
{ "TCP": { "443": { "HTTPS": true }, "8443": { "HTTPS": true }, "10000": { "HTTPS": true } },
  "Web": { "games.unicorn-geological.ts.net:443": { "Handlers": { "/": { "Proxy": "http://127.0.0.1:8780" } } },
           "games.unicorn-geological.ts.net:10000": { "Handlers": { "/": { "Proxy": "http://127.0.0.1:8792" }, "/deep-sweep": { "Proxy": "http://127.0.0.1:8793/deep-sweep" } } } } }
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
mkdir -p "$JEU/site/img" "$JEU/release" "$JEU/src"
page un
echo icone > "$JEU/site/icone.png"; echo image > "$JEU/site/img/western.jpg"
echo 'LISEZ-MOI : é' > "$JEU/release/LISEZ-MOI.txt"
echo '{ "version": "1.0.1", "url": "https://example.invalid/OCTORAIL.exe" }' > "$JEU/release/version.json"
echo 'jamais copié' > "$JEU/src/jeu.js"
fake_exe
git init -q -b une-branche "$JEU"
git -C "$JEU" config user.name essai; git -C "$JEU" config user.email essai@example.invalid
git -C "$JEU" config uploadpack.allowFilter true   # comme GitHub : « git fetch --filter »
git config --system --add safe.directory '*'
v1=$(publish "Version 1")
mkdir -p /etc/systemd/system/octorail-update.service.d
# Sans limite de démarrages : la répétition en fait plus en une minute que la minuterie en une heure.
printf '[Unit]\nStartLimitIntervalSec=0\n[Service]\nEnvironment=OCTORAIL_REPO=file://%s OCTORAIL_MIN_BYTES=1000000\n' "$JEU" > /etc/systemd/system/octorail-update.service.d/essai.conf
export OCTORAIL_REPO=file://$JEU OCTORAIL_MIN_BYTES=1000000 OCTORAIL_PUBLIC_TRIES=1
untouched() { [ ! -e /srv/octorail ] && [ ! -e $CADDY_SITE ] || die "install.sh a laissé des fichiers"; }

rejected() {   # rejected <raison attendue> : install.sh doit refuser, et pour cette raison
  local out; out=$(bash "$HERE/install.sh" 2>&1) && die "install.sh aurait dû refuser ($1)"
  grep -F "$1" <<< "$out" || die "mauvaise raison : $out"
}

step "Chemin public ou port local déjà pris, Caddyfile sans sites/ : refus, rien d'installé"
tailscale funnel --bg --https=10000 --set-path /octorail/ http://127.0.0.1:9999
rejected "sert déjà à autre chose"
tailscale funnel --https=10000 --set-path /octorail/ off
node -e 'require("net").createServer().listen(8794, "127.0.0.1")' & taken=$!
sleep 1
rejected "le port 8794 est déjà pris"
kill $taken; wait $taken || true
echo '# import sites/*.caddy' > /etc/caddy/Caddyfile
rejected "n'importe pas sites"
echo 'import sites/*.caddy' > /etc/caddy/Caddyfile
untouched

step "Configuration Caddy invalide : refus, l'autre site répond toujours"
echo 'http://:8798 { nimporte_quoi }' > /etc/caddy/sites/casse.caddy
rejected "configuration Caddy refusée"
[ ! -e $CADDY_SITE ] || die "site laissé dans une configuration invalide"
rm /etc/caddy/sites/casse.caddy; neighbour

step "Installation"
bash "$HERE/install.sh"
[ "$(handlers)" = "$OTHERS, /octorail $LOCAL" ] || die "Funnel mal configuré : $(handlers)"
systemctl --quiet is-enabled octorail-update.timer && systemctl --quiet is-active octorail-update.timer || die "minuterie arrêtée"
[ "$(card)" = "$CARD" ] || die "carte Kalyos : $(card)"
[ "$(online)" = "$v1" ] || die "version en ligne : $(online)"
serves un; neighbour
sha=$(sha256sum "$JEU/release/OCTORAIL.exe" | cut -d' ' -f1)
html=$(curl -fs "$LOCAL/")
for t in 'href="icone.png"' 'url(img/western.jpg)' 'href="OCTORAIL.exe"' 'href="LISEZ-MOI.txt"' 'href="./"' 'src="img/western.jpg"' "Version 1.0.1, 2 Mo. $sha"; do
  grep -qF "$t" <<< "$html" || die "page mal fabriquée, il manque : $t"
done
[ "$(curl -fs "$LOCAL/version.json")" = "{\"version\":\"1.0.1\",\"taille\":2000002,\"sha256\":\"$sha\"}" ] || die "version.json : $(curl -fs "$LOCAL/version.json")"
curl -fs "$LOCAL/OCTORAIL.exe" | cmp - "$JEU/release/OCTORAIL.exe" || die "exe différent"
[ "$(stat -c %U "$APP/index.html")" = octorail ] || die "site fabriqué par $(stat -c %U "$APP/index.html")"
[ ! -e /srv/octorail/work ] || die "dossier de travail laissé"
ss -ltnH 'sport = :8794' | grep -v '127.0.0.1:8794' && die "écoute sur une autre adresse"

step "Adresses et en-têtes"
get() { curl -s -o /dev/null -w "%{http_code} %{redirect_url}" "http://127.0.0.1:8794$1"; }
[ "$(get /octorail)" = "308 $LOCAL/" ] || die "sans barre finale : $(get /octorail)"
[ "$(get /octorail/img/western.jpg)" = "200 " ] && [ "$(get /octorail/icone.png)" = "200 " ] || die "image absente"
for path in / /octorail/absent /octorail/src/jeu.js /octorail/page.html /octorailx; do
  [ "$(get $path)" = "404 " ] || die "404 attendu sur $path : $(get $path)"
done
has() {   # has <chemin> <en-tête>...
  local head path=$1; shift
  head=$(curl -sI -H 'Accept-Encoding: gzip' "$LOCAL/$path" | tr -d '\r')
  for h in "$@"; do grep -qiF "$h" <<< "$head" || die "$path : en-tête absent : $h"; done
}
has "" "Content-Security-Policy: default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'" \
  "X-Content-Type-Options: nosniff" "Referrer-Policy: no-referrer" "Cache-Control: no-cache" "Content-Type: text/html; charset=utf-8"
has OCTORAIL.exe "Content-Type: application/vnd.microsoft.portable-executable" 'Content-Disposition: attachment; filename="OCTORAIL.exe"' \
  "Cache-Control: no-cache" "Content-Length: 2000002" "Accept-Ranges: bytes" "X-Content-Type-Options: nosniff"
has LISEZ-MOI.txt "Content-Type: text/plain; charset=utf-8" "Cache-Control: no-cache"
has img/western.jpg "Cache-Control: public, max-age=3600" "X-Content-Type-Options: nosniff"
has icone.png "Cache-Control: public, max-age=3600"
for path in "" OCTORAIL.exe img/western.jpg; do
  head=$(curl -sI -H 'Accept-Encoding: gzip' "$LOCAL/$path")
  ! grep -qi '^server:' <<< "$head" || die "en-tête Server présent"
  [ -z "$path" ] || ! grep -qi '^content-encoding:' <<< "$head" || die "$path compressé"
done

step "Reprise d'un téléchargement (Range, If-Range)"
etag=$(curl -sI "$LOCAL/OCTORAIL.exe" | tr -d '\r' | sed -n 's/^[Ee]tag: //p')
[ -n "$etag" ] || die "pas d'ETag"
range() { curl -s -o "$W/morceau" -w "%{http_code}" -H 'Accept-Encoding: gzip' -r 1000-1999 "$@" "$LOCAL/OCTORAIL.exe"; }
[ "$(range)" = 206 ] && cmp "$W/morceau" <(tail -c +1001 "$JEU/release/OCTORAIL.exe" | head -c 1000) || die "Range"
[ "$(range -H "If-Range: $etag")" = 206 ] || die "If-Range, même version"
[ "$(range -H 'If-Range: "autre"')" = 200 ] && cmp "$W/morceau" "$JEU/release/OCTORAIL.exe" || die "If-Range, autre version"

step "Installation relancée : rien ne change ; avec une configuration invalide, l'état précédent revient"
bash "$HERE/install.sh" | tail -3
serves un; neighbour
[ "$(card)" = "$CARD" ] || die "carte Kalyos : $(card)"
echo '# avant' >> $CADDY_SITE
echo 'http://:8798 { nimporte_quoi }' > /etc/caddy/sites/casse.caddy
rejected "configuration Caddy refusée"
grep -q '# avant' $CADDY_SITE || die "état précédent non remis"
rm /etc/caddy/sites/casse.caddy
serves un; neighbour

step "Mise à jour sans nouvel exe (branche par défaut renommée) : l'exe est partagé, pas retéléchargé"
git -C "$JEU" checkout -q -b autre-branche
old=$(inode)
page deux; sed -i 's|="/|="|g; s|url(/|url(|; s|href=""|href="./"|' "$JEU/site/page.html"   # page déjà relative
v2=$(publish "Version 2")
update || die "mise à jour refusée"
[ "$(online)" = "$v2" ] || die "mise à jour non appliquée"
serves deux
grep -qF 'href="./"' "$APP/index.html" && grep -qF 'url(img/western.jpg)' "$APP/index.html" || die "page relative abîmée"
journalctl -u octorail-update -n 8 -o cat --no-pager | grep -F "inchangé, pas retéléchargé" > /dev/null || die "exe retéléchargé"
[ "$(inode)" = "$old" ] && [ "$(stat -c %h "$APP/OCTORAIL.exe")" = 2 ] || die "exe non partagé"
[ "$(curl -sI "$LOCAL/OCTORAIL.exe" | tr -d '\r' | sed -n 's/^[Ee]tag: //p')" = "$etag" ] || die "ETag changé pour le même exe"

step "Sans changement : rien n'est fait ; dépôt injoignable : rien n'est noté"
[ -z "$(/usr/local/sbin/octorail-update)" ] || die "mise à jour relancée sans changement"
OCTORAIL_REPO=file://$W/absent /usr/local/sbin/octorail-update 2> /dev/null && die "dépôt absent accepté"
[ ! -s /srv/octorail/failed ] || die "commit noté à tort"

step "Nouvel exe"
fake_exe; echo '{ "version": "1.0.3" }' > "$JEU/release/version.json"; page deux
v2=$(publish "Version 3")
update || die "mise à jour refusée"
[ "$(online)" = "$v2" ] && [ "$(inode)" != "$old" ] || die "nouvel exe non pris"
curl -fs "$LOCAL/OCTORAIL.exe" | cmp - "$JEU/release/OCTORAIL.exe" || die "exe différent"

refused() {   # refused <raison attendue> : publie l'état du dépôt, qui doit être refusé, puis revient à la version en ligne
  local bad; bad=$(publish "Cassée : $1")
  step "Version cassée ($1) : l'ancienne reste en ligne"
  update && die "la version cassée aurait dû être refusée"
  journalctl -u octorail-update -n 15 -o cat --no-pager | grep -F "échec ($1" || die "mauvaise raison"
  grep -qx "$bad" /srv/octorail/failed || die "commit non noté"
  [ "$(online)" = "$v2" ] && [ ! -e "/srv/octorail/releases/$bad" ] && [ ! -e /srv/octorail/work ] || die "version cassée laissée"
  serves deux; neighbour
  update || die "version refusée réessayée"
  git -C "$JEU" rm -rq --cached . && git -C "$JEU" checkout -qf "$v2" -- . && git -C "$JEU" clean -qfd
}
echo '{ "version": "bientôt" }' > "$JEU/release/version.json"; refused "version au mauvais format"
rm "$JEU/release/OCTORAIL.exe"; refused "release/OCTORAIL.exe absent"
head -c 2000000 /dev/urandom > "$JEU/release/OCTORAIL.exe"; printf 'XX' | dd of="$JEU/release/OCTORAIL.exe" conv=notrunc status=none; refused "OCTORAIL.exe n'est pas un programme Windows"
fake_exe 1000; refused "OCTORAIL.exe trop petit"
echo '<SCRIPT src="x.js"></script>' >> "$JEU/site/page.html"; refused "balise <script>"
echo '<p>{{nouveau}}</p>' >> "$JEU/site/page.html"; refused "marqueur non remplacé"
echo '<img src="/img/absente.jpg">' >> "$JEU/site/page.html"; refused "img/absente.jpg, appelé par la page, est absent"
echo '<img src="https://example.invalid/x.jpg">' >> "$JEU/site/page.html"; refused "adresse non relative"
ln -s /etc/passwd "$JEU/site/img/fuite.jpg"; refused "lien symbolique"
head -c 60000000 /dev/zero > "$JEU/site/img/enorme.jpg"; refused "plus de 50 Mo dans site/"
# Une version que Caddy ne sert pas comme prévu : la règle ajoutée ici ne se déclenche que si img/panne.jpg existe.
sed -i 's|^\tredir /octorail .*|\t@panne file /img/panne.jpg\n\tredir @panne /panne\n&|' $CADDY_SITE; systemctl reload caddy
echo panne > "$JEU/site/img/panne.jpg"; refused "la page servie par Caddy n'est pas la bonne"

step "Caddy arrêté : rien n'est noté, la version passe au tour suivant ; --force avec sudo ; 3 versions gardées"
page trois
v3=$(publish "Version 4")
systemctl stop caddy
update && die "mise à jour faite sans Caddy"
systemctl start caddy
chmod 750 /srv/octorail   # version en ligne mal servie (403) : rien n'est téléchargé
update && die "mise à jour faite alors que la version en ligne est mal servie"
journalctl -u octorail-update -n 5 -o cat --no-pager | grep -F "mal servie par Caddy" || die "mauvaise raison"
chmod 755 /srv/octorail
grep -qx "$v3" /srv/octorail/failed && die "version refusée à tort"
echo "$v3" >> /srv/octorail/failed
/usr/local/sbin/octorail-update
serves deux
/usr/local/sbin/octorail-update --force
serves trois
[ "$(stat -c %U "$APP/index.html")" = octorail ] || die "--force lancé en root"
/usr/local/sbin/octorail-update --force > /dev/null; serves trois
for n in 5 6; do page "$n"; publish "Version $n" > /dev/null; update || die "version $n refusée"; done
serves 6; neighbour
[ "$(ls /srv/octorail/releases | wc -l)" = 3 ] || die "versions gardées : $(ls /srv/octorail/releases)"
[ "$(stat -c %h "$APP/OCTORAIL.exe")" = 3 ] || die "exe non partagé entre les 3 versions"
systemctl list-timers 'octorail-*' --no-pager

step "Retrait (commandes du README) : Ghostline et Deep Sweep gardent leur adresse, l'autre site répond"
tailscale funnel --https=10000 --set-path /octorail off
systemctl disable -q --now octorail-update.timer
rm $CADDY_SITE; systemctl reload caddy
[ "$(handlers)" = "$OTHERS" ] || die "Funnel : $(handlers)"
curl -s -m 5 -o /dev/null "$LOCAL/" && die "le site répond encore"
neighbour

echo; echo "test-install : tout est bon (${SECONDS} s)."
