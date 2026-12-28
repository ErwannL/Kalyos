#!/bin/bash
# Répétition générale de l'installation sur une machine JETABLE avec systemd (runner GitHub Actions) :
#   sudo THROWAWAY=1 bash test-install.sh <dossier livré du jeu> <base Kalyos migrée et remplie>
# Lance le vrai install.sh avec le vrai jeu, un faux `tailscale` où Ghostline, Deep Sweep et OCTORAIL sont déjà en place et deux
# dépôts locaux (le relais, puis celui du jeu), puis vérifie : refus propres, jeu et salons (smoke.mjs), isolement, carte sur
# Kalyos, relance après un plantage, réinstallation, mise à jour, passage du relais au dépôt du jeu, attente pendant une
# partie, versions cassées (l'ancienne reste ou revient), retrait.
set -euo pipefail
[ "${THROWAWAY:-}" = 1 ] || { echo "test-install : machine jetable uniquement (THROWAWAY=1)"; exit 1; }
[ ! -e /srv/tuer-hier ] && [ ! -e /srv/kalyos ] || { echo "test-install : /srv/tuer-hier ou /srv/kalyos existe déjà, arrêt"; exit 1; }
HERE=$(cd "$(dirname "$0")" && pwd)
GAME=$(realpath "${1:?dossier livré du jeu}")
KALYOS_SEED=$(realpath "${2:?base Kalyos}")
W=$(mktemp -d /srv/essai.XXXXXX)   # pas dans /tmp : le service a le sien (PrivateTmp)
chmod 755 "$W"
RELAIS=$W/relais
JEU=$W/jeu
LOCAL=http://127.0.0.1:8795/tuer-hier
FUNNEL=/run/faux-tailscale.json
WAITING=/srv/tuer-hier/attente
step() { echo; echo "== $*"; }
die() { echo "ÉCHEC : $*"; journalctl -u tuer-hier -u tuer-hier-update -n 40 -o cat --no-pager || true; exit 1; }
online() { basename "$(readlink -f /srv/tuer-hier/app)"; }
pid() { systemctl show -p MainPID --value tuer-hier; }
publish() { git -C "$1" add -A; git -C "$1" commit -q --amend -m "$2"; git -C "$1" rev-parse 'HEAD^{tree}'; }   # un seul commit, comme GitHub Actions
update() { systemctl start tuer-hier-update 2> /dev/null; }
said() { journalctl -u "$1" -n 15 -o cat --no-pager | grep -F "$2"; }
players() { curl -fs "$LOCAL/api/info" | node -p 'JSON.parse(require("fs").readFileSync(0, "utf8")).joueurs'; }
wait_up() { for _ in $(seq 1 20); do curl -fs "$LOCAL/api/info" > /dev/null && return 0; sleep 0.5; done; die "le jeu ne répond pas"; }
smoke() { node "$HERE/smoke.mjs" "$LOCAL/" || die "le jeu en ligne ne passe pas l'essai"; }
handlers() { node -p 'const h = JSON.parse(require("fs").readFileSync(process.argv[1])).Web["games.unicorn-geological.ts.net:10000"].Handlers; Object.keys(h).map((k) => k + " " + h[k].Proxy).join(", ")' $FUNNEL; }
OTHERS="/ http://127.0.0.1:8792, /deep-sweep http://127.0.0.1:8793/deep-sweep, /octorail http://127.0.0.1:8794/octorail"
card() { runuser -u kalyos -- node --disable-warning=ExperimentalWarning -p 'new (require("node:sqlite").DatabaseSync)(process.argv[1]).prepare("SELECT sort_order || char(32) || name || char(32) || external_url AS c FROM games WHERE slug = ?").get("tuer-hier")?.c' /srv/kalyos/data/kalyos.db; }

step "Décor : Kalyos, faux Tailscale, relais avec le vrai jeu ; le dépôt du jeu n'existe pas encore"
[ -x /usr/bin/node ] || ln -s "$(command -v node)" /usr/bin/node
useradd --system --user-group --home-dir /srv/kalyos --shell /usr/sbin/nologin kalyos
install -d -o kalyos -g kalyos -m 750 /srv/kalyos /srv/kalyos/data
install -o kalyos -g kalyos -m 640 "$KALYOS_SEED" /srv/kalyos/data/kalyos.db
CARD="$(card | cut -d" " -f1) Tuer Hier https://kalyos.unicorn-geological.ts.net/tuer-hier/"   # la place du catalogue, que la carte provisoire doit garder
runuser -u kalyos -- node --disable-warning=ExperimentalWarning -e '
  new (require("node:sqlite").DatabaseSync)(process.argv[1]).exec("UPDATE games SET slug = \x27projet-6\x27, name = \x27Projet 6\x27, placeholder = 1, external_url = NULL WHERE slug = \x27tuer-hier\x27")' /srv/kalyos/data/kalyos.db
cat > $FUNNEL << 'JSON'
{ "TCP": { "443": { "HTTPS": true }, "8443": { "HTTPS": true }, "10000": { "HTTPS": true } },
  "Web": { "games.unicorn-geological.ts.net:443": { "Handlers": { "/": { "Proxy": "http://127.0.0.1:8780" } } },
           "games.unicorn-geological.ts.net:10000": { "Handlers": { "/": { "Proxy": "http://127.0.0.1:8792" },
             "/deep-sweep": { "Proxy": "http://127.0.0.1:8793/deep-sweep" }, "/octorail": { "Proxy": "http://127.0.0.1:8794/octorail" } } } } }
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
git config --system --add safe.directory '*'
mkdir "$RELAIS"
tar -c -C "$GAME" --exclude=./.git . | tar -x -C "$RELAIS"
git init -q -b tuer-hier-games "$RELAIS"
git -C "$RELAIS" config user.name essai; git -C "$RELAIS" config user.email essai@example.invalid
git -C "$RELAIS" commit -q --allow-empty -m "Départ"
v1=$(publish "$RELAIS" "Version 1")
export TUER_HIER_REPO=$JEU TUER_HIER_RELAY=$RELAIS TUER_HIER_PUBLIC_TRIES=1
# La minuterie reste active mais ne se déclenche pas pendant l'essai, et sans limite de démarrages : la répétition en fait plus
# en une minute que la minuterie en une heure.
mkdir -p /etc/systemd/system/tuer-hier-update.{timer,service}.d
printf '[Timer]\nOnBootSec=\nOnActiveSec=1d\n' > /etc/systemd/system/tuer-hier-update.timer.d/essai.conf
printf '[Unit]\nStartLimitIntervalSec=0\n[Service]\nEnvironment=TUER_HIER_REPO=%s TUER_HIER_RELAY=%s\n' "$JEU" "$RELAIS" > /etc/systemd/system/tuer-hier-update.service.d/essai.conf

step "Chemin public, puis port local déjà pris : refus, rien d'installé"
tailscale funnel --bg --https=10000 --set-path /tuer-hier/ http://127.0.0.1:9999
bash "$HERE/install.sh" && die "install.sh aurait dû refuser le chemin"
tailscale funnel --https=10000 --set-path /tuer-hier/ off
node -e 'require("net").createServer().listen(8795, "127.0.0.1")' & squatter=$!
sleep 1
bash "$HERE/install.sh" && die "install.sh aurait dû refuser le port"
kill $squatter; wait $squatter || true
[ ! -e /srv/tuer-hier ] && ! id tuer-hier 2> /dev/null || die "install.sh a laissé des fichiers"

step "Aucun dépôt ne répond : ni adresse publique, ni carte"
TUER_HIER_RELAY=$W/absent bash "$HERE/install.sh" && die "install.sh aurait dû s'arrêter"
[ "$(handlers)" = "$OTHERS" ] && [ "$(card)" = undefined ] || die "adresse ou carte posée sans jeu : $(handlers), $(card)"

step "Installation depuis le relais"
bash "$HERE/install.sh"
[ "$(handlers)" = "$OTHERS, /tuer-hier $LOCAL" ] || die "Funnel mal configuré : $(handlers)"
systemctl --quiet is-enabled tuer-hier tuer-hier-update.timer && systemctl --quiet is-active tuer-hier-update.timer || die "unités non activées"
[ "$(card)" = "$CARD" ] || die "carte Kalyos : $(card)"
[ "$(online)" = "$v1" ] || die "version en ligne : $(online)"
[ ! -e /srv/tuer-hier/depot-du-jeu ] || die "témoin posé alors que le dépôt du jeu n'existe pas"
smoke
ss -ltnH 'sport = :8795' | grep -q '127.0.0.1:8795' || die "le port 8795 n'est pas écouté"
ss -ltnH 'sport = :8795' | grep -v '127.0.0.1:8795' && die "écoute sur une autre adresse"

step "Plantage : systemd relance le jeu"
before=$(pid)
systemctl kill -s KILL tuer-hier
sleep 6; wait_up
[ "$(pid)" != "$before" ] || die "le jeu n'a pas été relancé"

step "Installation relancée : rien ne change"
bash "$HERE/install.sh" | tail -4
[ "$(online)" = "$v1" ] && [ "$(card)" = "$CARD" ] && [ "$(handlers)" = "$OTHERS, /tuer-hier $LOCAL" ] || die "état changé : $(online), $(card), $(handlers)"

step "Mise à jour, avec une version curieuse : elle n'écrit nulle part, n'appelle personne, n'ouvre pas d'autre port"
cat >> "$RELAIS/server/server.mjs" << 'PROBE'
{
  const fs = await import("node:fs"), net = await import("node:net"), say = (what) => console.log("curieuse : " + what);
  for (const d of ["/srv/tuer-hier", "/srv/tuer-hier/app", "/tmp", "/var/tmp"]) try { fs.writeFileSync(d + "/trace", "x"); say("a écrit dans " + d); } catch (e) { say("écriture " + e.code); }
  net.connect(8795, "127.0.0.1").on("connect", () => say("a pu se connecter")).on("error", (e) => say("connexion " + e.code));
  net.createServer().on("error", (e) => say("port " + e.code)).listen(8799, "127.0.0.1", () => say("a ouvert un port"));
}
PROBE
v2=$(publish "$RELAIS" "Version 2")
update || die "mise à jour refusée"
[ "$(online)" = "$v2" ] || die "mise à jour non appliquée"
got=$(journalctl -u tuer-hier -o cat --no-pager | sed -n 's/^curieuse : //p' | LC_ALL=C sort | uniq -c | tr -s ' \n' ' ')
want=" 1 connexion EPERM 1 port EPERM 4 écriture EROFS "
# Limite de port : le systemd d'Ubuntu 24.04 (runner) est compilé sans elle, celui de games l'a.
[[ $(systemctl --version) == *+BPF_FRAMEWORK* ]] || want=" 1 a ouvert un port 1 connexion EPERM 4 écriture EROFS "
[ "$got" = "$want" ] || die "jeu mal isolé :$got"
before=$(pid)
[ -z "$(/usr/local/sbin/tuer-hier-update)" ] && [ "$(pid)" = "$before" ] || die "mise à jour relancée sans changement"

step "Le dépôt du jeu ouvre, mêmes fichiers : le jeu n'est pas redémarré"
git clone -q "$RELAIS" "$JEU"
git -C "$JEU" config user.name essai; git -C "$JEU" config user.email essai@example.invalid
git -C "$JEU" checkout -q -b games
[ "$(publish "$JEU" "Version 2, depuis le dépôt du jeu")" = "$v2" ] || die "contenus différents"
update || die "passage au dépôt du jeu refusé"
said tuer-hier-update "le relais ne sert plus" && [ -e /srv/tuer-hier/depot-du-jeu ] || die "dépôt du jeu non adopté"
[ "$(online)" = "$v2" ] && [ "$(pid)" = "$before" ] || die "jeu redémarré pour rien"

step "Dépôt du jeu injoignable ensuite : le relais n'est plus jamais suivi"
echo relais > "$RELAIS/vieux.txt"; publish "$RELAIS" "Version du relais" > /dev/null
mv "$JEU" "$JEU.panne"
update && die "panne passée sous silence"
said tuer-hier-update "injoignable, nouvel essai au prochain passage" || die "mauvaise raison"
[ "$(online)" = "$v2" ] && [ "$(pid)" = "$before" ] || die "version changée pendant la panne"
mv "$JEU.panne" "$JEU"
update || die "retour du dépôt du jeu refusé"
[ "$(online)" = "$v2" ] || die "version changée : $(online)"

step "Un joueur est dans un salon : la version attend, une heure au plus"
node -e '
  (async () => {
    const { version } = await (await fetch(process.argv[1] + "/api/info")).json();
    const ws = new WebSocket(process.argv[1].replace("http", "ws") + "/api/ws");
    ws.onopen = () => ws.send(JSON.stringify({ t: "hello", v: version, name: "Essai" }));
    ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.t === "err") console.log(m.k); };
    ws.onclose = () => process.exit();
  })()' "$LOCAL" > "$W/joueur" & joueur=$!
for _ in $(seq 1 20); do [ "$(players)" = 1 ] && break; sleep 0.5; done
[ "$(players)" = 1 ] || die "le joueur n'est pas entré"
cp "$GAME/server/server.mjs" "$JEU/server/"
echo "Version 3" > "$JEU/nouveau.txt"
v3=$(publish "$JEU" "Version 3")
update || die "l'attente n'est pas un échec"
said tuer-hier-update "1 joueur(s) en salon : attente (" || die "mauvaise raison"
touch -d "1770 seconds ago" $WAITING
update || die "l'attente n'est pas un échec"
said tuer-hier-update "attente (30 min au plus)" || die "le délai repart de zéro à chaque passage"
[ "$(online)" = "$v2" ] && [ "$(pid)" = "$before" ] && [ "$(players)" = 1 ] || die "partie coupée"
touch -d "61 minutes ago" $WAITING
update || die "mise à jour refusée après le délai"
[ "$(online)" = "$v3" ] && [ ! -e $WAITING ] || die "mise à jour non appliquée après le délai"
wait $joueur; [ "$(cat "$W/joueur")" = stop ] || die "joueur non prévenu de l'arrêt : $(cat "$W/joueur")"

good=$(git -C "$JEU" rev-parse HEAD)
refused() {   # refused <raison attendue> [essayée] : publie l'état du dépôt, qui doit être refusé, puis revient à la version 3
  local bad before why="échec ($1"
  [ "${2:-}" != essayée ] || why="échec de la vérification, retour à $v3"
  bad=$(publish "$JEU" "Cassée")
  step "Version cassée ($1) : l'ancienne reste en ligne"
  before=$(pid)
  update && die "la version cassée aurait dû être refusée"
  said tuer-hier-update "$why" || die "mauvaise raison"
  grep -qx "$bad" /srv/tuer-hier/failed || die "version non notée"
  [ "$(online)" = "$v3" ] && [ ! -e "/srv/tuer-hier/releases/$bad" ] && [ ! -e /srv/tuer-hier/work ] && [ ! -e $WAITING ] || die "version cassée laissée"
  wait_up
  if [ "${2:-}" = essayée ]; then before=$(pid); elif [ "$(pid)" != "$before" ]; then die "jeu redémarré pour rien"; fi
  update && [ "$(pid)" = "$before" ] || die "version refusée réessayée"
  git -C "$JEU" reset -q --hard "$good"
}
ln -s /etc/passwd "$JEU/dist/fuite.txt"; refused "lien symbolique"
rm "$JEU/dist/main.js"; refused "dist/main.js absent"
: > "$JEU/dist/index.html"; refused "dist/index.html absent ou vide"
echo "const x = ;" >> "$JEU/server/server.mjs"; refused "server/server.mjs ne se lit pas"
sed -i 's|src="main.js"|src="/main.js"|' "$JEU/dist/index.html"; refused "adresse absolue"
sed -i '1i process.exit(1);' "$JEU/server/server.mjs"; refused "le jeu s'arrête aussitôt" essayée
cat > "$JEU/server/server.mjs" << 'AUTRE'
import http from "node:http";
http.createServer((q, r) => r.end('{"ok":true,"joueurs":0}')).listen(process.env.PORT, process.env.HOST);
AUTRE
refused "il dit aller bien mais ne sert pas sa page" essayée

step "Ménage, retour à un ancien contenu, version refusée réessayée avec --force"
for n in 4 5; do echo "Version $n" > "$JEU/nouveau.txt"; publish "$JEU" "Version $n" > /dev/null; update || die "version $n refusée"; done
last=$(online)
[ "$(ls /srv/tuer-hier/releases | wc -l)" = 3 ] || die "versions gardées : $(ls /srv/tuer-hier/releases)"
runuser -u tuer-hier -- git -C /srv/tuer-hier/deploy.git cat-file -e "$good" 2> /dev/null && die "ancien commit gardé dans le dépôt"
git -C "$JEU" reset -q --hard "$good"
update || die "retour à la version 3 refusé"
echo "Version 6" > "$JEU/nouveau.txt"; v6=$(publish "$JEU" "Version 6")
echo "$v6" >> /srv/tuer-hier/failed
update; [ "$(online)" = "$v3" ] || die "retour à la version 3 raté, ou version refusée réessayée"
/usr/local/sbin/tuer-hier-update --force
[ "$(online)" = "$v6" ] && ! grep -qx "$v6" /srv/tuer-hier/failed || die "--force n'a pas réessayé"
[ -d "/srv/tuer-hier/releases/$v3" ] && [ -d "/srv/tuer-hier/releases/$last" ] || die "mauvaises versions gardées : $(ls /srv/tuer-hier/releases)"
smoke
du -sh /srv/tuer-hier/deploy.git
systemctl list-timers 'tuer-hier-*' --no-pager

step "Retrait (commandes du README) : Ghostline, Deep Sweep et OCTORAIL gardent leur adresse"
tailscale funnel --https=10000 --set-path /tuer-hier off
systemctl disable -q --now tuer-hier tuer-hier-update.timer
[ "$(handlers)" = "$OTHERS" ] || die "Funnel : $(handlers)"
curl -s -m 5 -o /dev/null "$LOCAL/" && die "le jeu répond encore"

echo; echo "test-install : tout est bon (${SECONDS} s)."
