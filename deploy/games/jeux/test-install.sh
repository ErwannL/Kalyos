#!/bin/bash
# Répétition générale sur une machine JETABLE avec systemd, Caddy et le vrai tailscaled (runner GitHub Actions) :
#   sudo THROWAWAY=1 bash test-install.sh <base Kalyos migrée et remplie> [commande de l'essai dans un navigateur]
# Vrai install.sh, vrai Caddy, vrai Ghostline, vrai deuxième tailscaled (sans compte) ; fausses pages pour Kalyos et les trois autres
# jeux, et fausse commande `tailscale`, qui tient les deux Funnel. Vérifie : refus sans rien changer, adresses, liens de Kalyos,
# réinstallation, retour en arrière.
set -euo pipefail
[ "${THROWAWAY:-}" = 1 ] || { echo "test-install : machine jetable uniquement (THROWAWAY=1)"; exit 1; }
[ ! -e /srv/jeux ] && [ ! -e /srv/kalyos ] && [ ! -e /etc/caddy/sites ] || { echo "test-install : /srv/jeux, /srv/kalyos ou /etc/caddy/sites existe déjà, arrêt"; exit 1; }
HERE=$(cd "$(dirname "$0")" && pwd)
ROOT=$(cd "$HERE/../../.." && pwd)
KALYOS_SEED=$(realpath "${1:?base Kalyos}")
NAVIGATEUR=${2:-}
W=$(mktemp -d /srv/essai.XXXXXX)
chmod 755 "$W"
J=kalyos.unicorn-geological.ts.net
G=games.unicorn-geological.ts.net
export JEUX_PUBLIC_IP=127.0.0.1 JEUX_PUBLIC_TRIES=1 JEUX_RENAME_TRIES=2 KALYOS_TRIES=5
F=/run/faux-tailscale.json
step() { echo; echo "== $*"; }
die() {
  echo "ÉCHEC : $*"
  journalctl -u caddy -u tailscale-jeux -n 40 -o cat --no-pager || true
  # Le décor d'essai à part, avec les ports tenus : un frontal qui ne démarre pas ne disait pas pourquoi.
  journalctl -u 'essai-*' -n 40 --no-pager || true; ss -ltnp || true
  exit 1
}
refuse() { bash "$HERE/install.sh" "$@" && die "install.sh aurait dû refuser"; [ "$(funnel)" = "$AVANT" ] || die "ancienne adresse changée : $(funnel)"; [ "$(liens)" = "$LIENS" ] || die "liens changés"; portail_ancien; }
portail_ancien() { [ "$(page "https://$G/studio")" = "200 " ] && grep -qx "SITE_URL=https://$G" /etc/kalyos.env || die "le site n'est plus à son ancienne adresse"; }
funnel() { node -p 'const h = JSON.parse(require("fs").readFileSync(process.argv[1])).games; Object.keys(h).sort().map((k) => k + " " + h[k]).join(", ")' $F; }
liens() { runuser -u kalyos -- node --disable-warning=ExperimentalWarning -p 'new (require("node:sqlite").DatabaseSync)(process.argv[1]).prepare("SELECT slug || char(32) || external_url AS c FROM games WHERE slug IN (\x27ghostline\x27, \x27deep-sweep\x27, \x27octorail\x27, \x27tuer-hier\x27, \x27lumiraw\x27) ORDER BY sort_order").all().map((r) => r.c).join("\n")' /srv/kalyos/data/kalyos.db; }
get() { curl -s -m 10 -o /dev/null -w '%{http_code} %{redirect_url}' --resolve "$J:443:127.0.0.1" --resolve "$G:443:127.0.0.1" --resolve "$G:10000:127.0.0.1" "$@"; }
page() { get -H 'Accept: text/html,*/*;q=0.8' "$@"; }

step "Décor : Kalyos, les quatre jeux, Caddy, certificat, faux Tailscale"
[ -x /usr/bin/node ] || ln -s "$(command -v node)" /usr/bin/node
[ -x /usr/sbin/tailscaled ] || die "tailscaled absent"
useradd --system --user-group --home-dir /srv/kalyos --shell /usr/sbin/nologin kalyos
install -d -o kalyos -g kalyos -m 750 /srv/kalyos /srv/kalyos/data
install -o kalyos -g kalyos -m 640 "$KALYOS_SEED" /srv/kalyos/data/kalyos.db
runuser -u kalyos -- /usr/bin/node --disable-warning=ExperimentalWarning --input-type=module - /srv/kalyos/data/kalyos.db ancienne < "$HERE/liens.mjs"
mkdir -p /srv/deep-sweep/app/jouer /srv/octorail/app
echo '<title>Deep Sweep</title>' | tee /srv/deep-sweep/app/index.html > /srv/deep-sweep/app/jouer/index.html
echo '<title>OCTORAIL</title>' > /srv/octorail/app/index.html
cat > "$W/tuer-hier.mjs" << 'JEU'
import http from "node:http";
http.createServer((q, r) => { if (q.url === "/tuer-hier") { r.writeHead(308, { location: "/tuer-hier/" }); r.end(); return; } if (q.url === "/tuer-hier/evasion") { r.writeHead(302, { location: "/admin", "service-worker-allowed": "/", "set-cookie": "session=pirate; Path=/" }); r.end(); return; } const api = q.url.endsWith("/api/info"); r.setHeader("content-type", api ? "application/json" : "text/html"); r.setHeader("cross-origin-opener-policy", "same-origin"); r.end(api ? JSON.stringify({ jeu: "tuer-hier", ip: q.headers["x-forwarded-for"], cookie: q.headers.cookie ?? "aucun" }) : "<title>TUER HIER</title>"); }).listen(8795, "127.0.0.1");
JEU
systemd-run -q --unit=essai-tuer-hier /usr/bin/node "$W/tuer-hier.mjs"
cat > "$W/lumiraw.mjs" << 'LUMIRAW'
import { existsSync } from "node:fs";
import http from "node:http";
http.createServer((q, r) => { const pret = q.url.startsWith("/lumiraw/") && existsSync("/run/lumiraw-pret"); r.statusCode = pret ? 200 : 404; r.setHeader("set-cookie", ["sid=neuf; Max-Age=60; Path=/; HttpOnly", "sid=; Path=/"]); r.setHeader("location", "/admin"); r.setHeader("cross-origin-opener-policy", "same-origin"); r.end(`<title>Lumiraw</title>${q.url} [${q.headers.cookie ?? ""}] ${q.headers["x-forwarded-for"]}`); }).listen(8790, "127.0.0.1");
LUMIRAW
systemd-run -q --unit=essai-lumiraw /usr/bin/node "$W/lumiraw.mjs"
systemd-run -q --unit=essai-ghostline -E HOST=127.0.0.1 -E PORT=8792 -E DATA="$W/ghostline" -E TRUST_PROXY=1 /usr/bin/node "$ROOT/jeux/ghostline/server.js"
cat > "$W/kalyos.mjs" << 'SITE'
import { existsSync } from "node:fs";
import http from "node:http";
if (existsSync("/run/kalyos-en-panne") && process.env.SITE_URL.includes("//kalyos.")) process.exit(1);
http.createServer((q, r) => { r.statusCode = q.url === "/inconnu" ? 404 : 200; r.setHeader("content-type", "text/html"); r.setHeader("x-site", process.env.SITE_URL); r.end(`<title>Kalyos</title>${q.method} ${q.url} ${q.headers.host} ${q.headers.cookie ?? ""}`); }).listen(3100, "127.0.0.1");
SITE
printf 'AUTRE=garde\nSITE_URL=https://%s\nDERNIER=1\n' "$G" > /etc/kalyos.env
chown root:kalyos /etc/kalyos.env && chmod 640 /etc/kalyos.env
printf '[Service]\nUser=kalyos\nEnvironmentFile=/etc/kalyos.env\nExecStart=/usr/bin/node %s/kalyos.mjs\n' "$W" > /etc/systemd/system/kalyos.service
systemctl daemon-reload && systemctl start kalyos
openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -keyout "$W/cle.pem" -out "$W/cert.pem" -days 2 -subj /CN=essai -addext "subjectAltName=DNS:$J,DNS:$G" 2> /dev/null
chmod 644 "$W/cle.pem"
cp "$W/cert.pem" /usr/local/share/ca-certificates/essai.crt && update-ca-certificates > /dev/null 2>&1
# Les deux Funnel : même rôle que Tailscale (HTTPS, puis le port local choisi), avec l'adresse du joueur dans X-Forwarded-For.
frontal() {   # frontal <port local de la nouvelle adresse> <port local de la racine de l'ancienne>
  cat > "$W/frontal.caddy" << CADDY
{
	admin off
	auto_https off
}
https://$J:443 {
	tls $W/cert.pem $W/cle.pem
	reverse_proxy 127.0.0.1:$1 {
		header_up X-Forwarded-For 203.0.113.7
	}
}
https://$G:443 {
	tls $W/cert.pem $W/cle.pem
	reverse_proxy 127.0.0.1:8780
}
https://$G:10000 {
	tls $W/cert.pem $W/cle.pem
	reverse_proxy 127.0.0.1:$2
}
CADDY
  systemctl stop essai-frontal 2> /dev/null || true
  systemd-run -q --collect --unit=essai-frontal -E HOME="$W" "$(command -v caddy)" run --adapter caddyfile --config "$W/frontal.caddy"
  for _ in $(seq 1 40); do (exec 3<> /dev/tcp/127.0.0.1/10000) 2> /dev/null && return; sleep .25; done; die "frontal arrêté"
}
AVANT="/ http://127.0.0.1:8792, /deep-sweep http://127.0.0.1:8793/deep-sweep, /octorail http://127.0.0.1:8794/octorail, /tuer-hier http://127.0.0.1:8795/tuer-hier"
node -e 'require("fs").writeFileSync(process.argv[1], JSON.stringify({ etat: "Running", nom: "kalyos", jeux: null, games: Object.fromEntries(process.argv[2].split(", ").map((x) => x.split(" "))) }))' $F "$AVANT"
cat > /usr/local/bin/tailscale << 'STUB'
#!/usr/bin/node
// Faux tailscale : refuse toute commande qu'install.sh n'utilise pas. Option --socket = le deuxième appareil, « kalyos ».
const fs = require("fs"), file = "/run/faux-tailscale.json", args = process.argv.slice(2), s = JSON.parse(fs.readFileSync(file));
const jeux = args[0] === "--socket=/run/tailscale-jeux/tailscaled.sock"; if (jeux) args.shift(); const line = args.join(" ");
let m; const non = () => { console.error("faux tailscale : commande inattendue : " + process.argv.slice(2).join(" ")); process.exit(1); };
if (jeux) {
  if (!fs.existsSync("/run/tailscale-jeux/tailscaled.sock")) { console.error("tailscaled arrêté"); process.exit(1); }
  if (line === "status --json") console.log(JSON.stringify({ BackendState: s.etat, Self: { DNSName: s.etat === "Running" ? s.nom + ".unicorn-geological.ts.net." : "", KeyExpiry: "2027-06-25T12:00:00Z" } }));
  else if (line === "up --hostname=kalyos --accept-dns=false --timeout=10m") { if (s.refus) process.exit(1); s.etat = "Running"; }
  else if (line === "set --hostname=kalyos") { if (!s.pris) s.nom = "kalyos"; }
  else if (line === "funnel --bg http://127.0.0.1:8796") s.jeux = args[2];
  else non();
} else if (line === "serve status --json") console.log(JSON.stringify({ Web: { "games.unicorn-geological.ts.net:10000": { Handlers: Object.fromEntries(Object.entries(s.games).map(([k, Proxy]) => [k, { Proxy }])) } } }, null, 2));
else if ((m = line.match(/^funnel --bg --https=10000 (http\S+)$/))) s.games["/"] = m[1];
else if ((m = line.match(/^funnel --bg --https=10000 --set-path (\S+) (http\S+)$/))) s.games[m[1]] = m[2];
else if ((m = line.match(/^funnel --https=10000 --set-path (\S+) off$/)) && s.games[m[1]]) delete s.games[m[1]];
else non();
fs.writeFileSync(file, JSON.stringify(s));
STUB
chmod 755 /usr/local/bin/tailscale
reglage() { node -e 'const f = process.argv[1], fs = require("fs"); fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f)), ...JSON.parse(process.argv[2]) }))' $F "$1"; }
mkdir /etc/caddy/sites
echo 'import sites/*.caddy' > /etc/caddy/Caddyfile
cp "$HERE/../deep-sweep/deep-sweep.caddy" "$HERE/../octorail/octorail.caddy" /etc/caddy/sites/
sed '/# renvoi : début/,/# renvoi : fin/d' "$HERE/../kalyos-funnel.caddy" > /etc/caddy/sites/kalyos-funnel.caddy   # comme avant ce changement
printf 'http://:8799 {\n\tbind 127.0.0.1\n\trespond voisin\n}\n' > /etc/caddy/sites/voisin.caddy
systemctl restart caddy
voisin() { [ "$(curl -fs -m 5 http://127.0.0.1:8799/)" = voisin ] || die "l'autre site de Caddy ne répond plus"; }
LIENS=$(liens)
frontal 8796 8792

step "Refus : Caddyfile sans sites/, configuration invalide, jeu arrêté ; rien n'a changé"
echo '# import sites/*.caddy' > /etc/caddy/Caddyfile; refuse
echo 'import sites/*.caddy' > /etc/caddy/Caddyfile
echo 'http://:8798 { nimporte_quoi }' > /etc/caddy/sites/casse.caddy; refuse; rm /etc/caddy/sites/casse.caddy
systemctl stop essai-tuer-hier; refuse; voisin
systemd-run -q --unit=essai-tuer-hier /usr/bin/node "$W/tuer-hier.mjs"; sleep 1
systemctl stop kalyos
if bash "$HERE/install.sh"; then die "install.sh aurait dû refuser : Kalyos arrêté"; fi
systemctl start kalyos; sleep 1
[ ! -e /etc/caddy/sites/jeux.caddy ] || die "routage laissé en place"

step "Refus : appareil pas validé, puis nom déjà pris ; l'ancienne adresse n'a pas changé"
reglage '{ "etat": "NeedsLogin", "refus": true }'; refuse
reglage '{ "refus": false, "pris": true, "nom": "kalyos-1" }'; refuse
reglage '{ "etat": "NeedsLogin", "pris": false, "nom": "ancien-nom" }'   # validé sous un autre nom : install.sh le renomme

step "Refus : la nouvelle adresse ne répond pas depuis Internet"
frontal 8799 8792; refuse
frontal 8796 8792

step "Installation"
bash "$HERE/install.sh" | tee "$W/sortie"
grep -q "Disable key expiry" "$W/sortie" || die "expiration non signalée"
[ "$(funnel)" = "/ http://127.0.0.1:8797" ] || die "ancienne adresse : $(funnel)"
frontal 8796 8797
systemctl --quiet is-enabled tailscale-jeux && systemctl --quiet is-active tailscale-jeux || die "deuxième tailscaled arrêté"
[ "$(ps -o user= -p "$(systemctl show -p MainPID --value tailscale-jeux)")" != root ] || die "deuxième tailscaled lancé en root"
[ "$(liens)" = "$(sed -E "s#https://$G:10000/(.+)#https://$J/\1#; s#https://$G:10000\$#https://$J/ghostline/#" <<< "$LIENS")" ] || die "liens : $(liens)"
grep -q "lumiraw https://$G:8443" <<< "$(liens)" || die "lien de Lumiraw changé avant que son site soit prêt"
voisin

step "Adresses"
attendu() { [ "$1" = "$2" ] || die "« $1 » au lieu de « $2 »"; }
attendu "$(page "https://$G:10000/?salon=ABCDEF")" "302 https://$J/ghostline/?salon=ABCDEF"
attendu "$(page "https://$G:10000/confidentialite.html")" "302 https://$J/ghostline/confidentialite.html"
for j in deep-sweep octorail tuer-hier; do attendu "$(page "https://$G:10000/$j/")" "302 https://$J/$j/"; attendu "$(page "https://$J/$j")" "308 https://$J/$j/"; done
attendu "$(page "https://$G:10000/deep-sweep/jouer/")" "302 https://$J/deep-sweep/jouer/"
for u in ghostline deep-sweep/jouer; do attendu "$(page "https://$J/$u")" "308 https://$J/$u/"; done
for u in "" admin compte/connexion ascendrya api/v1/games favicon.ico; do attendu "$(page "https://$J/$u")" "200 "; done
attendu "$(page "https://$J/inconnu")" "404 "
for h in $J $G; do attendu "$(get "https://$h/api/internal/identity")" "404 "; done
# L'ancienne adresse du site : les pages renvoient, le reste répond.
for u in "" "studio?x=1" admin/jeux compte ascendrya ghostline "abonnement/confirmer?token=abc"; do attendu "$(page "https://$G/$u")" "302 https://$J/$u"; done
for u in api/v1/games _next/static/a.js media/x favicon.ico; do attendu "$(get "https://$G/$u")" "200 "; done
attendu "$(get -X POST -d a=1 "https://$G/compte/connexion")" "200 "
attendu "$(get -H 'RSC: 1' "https://$G/studio")" "200 "
attendu "$(page "https://$G/play")" "302 https://ascendrya.com/play"
entete() { curl -s -m 10 -o /dev/null -D - --resolve "$J:443:127.0.0.1" "$2" | tr -d '\r' | sed -n "s/^$1: //Ip"; }
attendu "$(entete x-site "https://$J/")" "https://$J"
attendu "$(stat -c '%U:%G %a' /etc/kalyos.env) $(grep -vc '^SITE_URL=' /etc/kalyos.env)" "root:kalyos 640 2"
# Une page ouverte avant le changement continue de marcher à l'ancienne adresse.
for u in api/info game.js tuer-hier/api/info deep-sweep/ octorail/; do attendu "$(get "https://$G:10000/$u")" "200 "; done
curl -fs --resolve "$J:443:127.0.0.1" "https://$J/tuer-hier/api/info" | grep -q '"ip":"203.0.113.7"' || die "adresse du joueur perdue"

step "Les jeux et le site partagent une adresse : barrière"
attendu "$(entete cross-origin-opener-policy "https://$J/admin")" same-origin
attendu "$(entete cross-origin-opener-policy "https://$J/api/internal/x")" same-origin
attendu "$(entete cross-origin-opener-policy "https://$J/tuer-hier/")" ""
for j in ghostline deep-sweep octorail tuer-hier; do entete content-security-policy "https://$J/$j/api/info" | grep -q "connect-src https://$J/$j/ " || die "barrière absente : $j"; done
curl -fs --resolve "$J:443:127.0.0.1" -H 'Cookie: session=secret' "https://$J/tuer-hier/api/info" | grep -q '"cookie":"aucun"' || die "un jeu reçoit les cookies de Kalyos"
for h in location service-worker-allowed set-cookie; do attendu "$(entete $h "https://$J/tuer-hier/evasion")" ""; done
systemctl stop essai-tuer-hier
entete content-security-policy "https://$J/tuer-hier/" | grep -q "connect-src https://$J/tuer-hier/ " || die "barrière absente d'une page d'erreur"
systemd-run -q --unit=essai-tuer-hier /usr/bin/node "$W/tuer-hier.mjs"; sleep 1

step "Lumiraw : son site et ses comptes sous /lumiraw/"
attendu "$(page "https://$J/lumiraw/")" "404 "
touch /run/lumiraw-pret
attendu "$(page "https://$J/lumiraw")" "308 https://$J/lumiraw/"
lumiraw() { curl -fs --resolve "$J:443:127.0.0.1" "$@" "https://$J/lumiraw/me"; }
attendu "$(lumiraw -H 'Cookie: kalyos_session=secret; sid=a.b%2Fc; demenage=1')" "<title>Lumiraw</title>/lumiraw/me [sid=a.b%2Fc] 203.0.113.7"
attendu "$(lumiraw -H 'Cookie: kalyos_session=secret')" "<title>Lumiraw</title>/lumiraw/me [sid=] 203.0.113.7"
attendu "$(entete set-cookie "https://$J/lumiraw/me" | paste -sd '|')" "sid=neuf; Max-Age=60; Path=/lumiraw/; HttpOnly|sid=; Path=/lumiraw/"
for h in location cross-origin-opener-policy; do attendu "$(entete $h "https://$J/lumiraw/me")" ""; done
entete content-security-policy "https://$J/lumiraw/" | grep -q "connect-src https://$J/lumiraw/ " || die "barrière absente : lumiraw"

step "Première visite d'un jeu"
titre() { curl -fs --resolve "$J:443:127.0.0.1" -H 'Accept: text/html' "$@" | grep -o '<title>[^<]*'; }
attendu "$(titre "https://$J/ghostline/")" "<title>Un instant…"
attendu "$(titre -H 'Cookie: a=b; demenage=1' "https://$J/ghostline/")" "<title>Ghostline"
attendu "$(titre -A 'Discordbot/2.0' "https://$J/ghostline/")" "<title>Ghostline"
attendu "$(titre "https://$J/octorail/")" "<title>OCTORAIL"
attendu "$(get "https://$G:10000/_demenagement/depart.html")" "200 "
attendu "$(get "https://$G:10000/_demenagement/arrivee.html")" "404 "

if [ -n "$NAVIGATEUR" ]; then step "Dans un navigateur : progression recopiée"; bash -c "$NAVIGATEUR" || die "essai dans le navigateur"; fi

step "Installation relancée : rien ne change, un lien modifié dans l'admin est gardé"
runuser -u kalyos -- node --disable-warning=ExperimentalWarning -e 'new (require("node:sqlite").DatabaseSync)(process.argv[1]).exec("UPDATE games SET external_url = \x27https://exemple.fr/\x27 WHERE slug = \x27octorail\x27")' /srv/kalyos/data/kalyos.db
avant=$(systemctl show -p MainPID --value tailscale-jeux)
bash "$HERE/install.sh" > /dev/null
[ "$(systemctl show -p MainPID --value tailscale-jeux)" = "$avant" ] || die "deuxième tailscaled redémarré pour rien"
[ "$(funnel)" = "/ http://127.0.0.1:8797" ] || die "ancienne adresse : $(funnel)"
liens | grep -q "octorail https://exemple.fr/" || die "lien de l'admin écrasé"
liens | grep -q "lumiraw https://$J/lumiraw/" || die "lien de Lumiraw pas changé une fois son site prêt"

step "Retour du site seul, puis Kalyos qui ne redémarre pas : état précédent remis"
bash "$HERE/install.sh" --retour-site
portail_ancien
attendu "$(page "https://$J/")" "200 "
attendu "$(page "https://$G:10000/tuer-hier/")" "302 https://$J/tuer-hier/"
touch /run/kalyos-en-panne
if bash "$HERE/install.sh"; then die "install.sh aurait dû signaler Kalyos en panne"; fi
rm /run/kalyos-en-panne; sleep 1
portail_ancien
bash "$HERE/install.sh" > /dev/null
attendu "$(page "https://$G/studio")" "302 https://$J/studio"

step "Retour en arrière"
bash "$HERE/install.sh" --retour
portail_ancien
[ "$(funnel)" = "$AVANT" ] || die "ancienne adresse : $(funnel)"
liens | grep -q "ghostline https://$G:10000\$" && liens | grep -q "lumiraw https://$G:8443\$" || die "liens : $(liens)"
[ ! -e /etc/caddy/sites/jeux.caddy ] && ! systemctl --quiet is-active tailscale-jeux || die "reste de l'installation"
voisin

echo; echo "test-install : tout est bon (${SECONDS} s)."
