#!/bin/bash
# Adresse commune de Kalyos et des jeux, sans port, sur le serveur games (voir ../README.md, « Adresse commune ») :
#   cd "$(mktemp -d)" && git clone -q --depth 1 -b main https://github.com/ErwannL/Kalyos && sudo bash Kalyos/deploy/games/jeux/install.sh
# https://kalyos.unicorn-geological.ts.net/ et /{ghostline,deep-sweep,octorail,tuer-hier}/ : deuxième appareil Tailscale « kalyos » sur la même
# machine, devant le Caddy déjà en place. Lumiraw y est aussi, sous /lumiraw/. Les anciennes adresses (games, et games port 10000 pour les jeux) y renvoient ensuite.
# Dans l'ordre : rien n'est changé aux anciennes adresses tant que la nouvelle ne sert pas le site et les quatre jeux depuis Internet.
# Relançable sans risque. Retour en arrière : la même commande avec --retour-site (le site seul revient à games) ou --retour (tout).
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
cd /
NOM=kalyos
DOMAINE=unicorn-geological.ts.net
NOUVELLE=https://$NOM.$DOMAINE
ANCIENNE=https://games.$DOMAINE:10000
CADDYFILE=/etc/caddy/Caddyfile
CADDY_SITE=/etc/caddy/sites/jeux.caddy
FICHIERS=/srv/jeux
PORTAIL=/etc/caddy/sites/kalyos-funnel.caddy
KALYOS_ENV=/etc/kalyos.env
KALYOS_DB=/srv/kalyos/data/kalyos.db
RENOMMAGE=${JEUX_RENAME_TRIES:-30}
ESSAIS=${JEUX_PUBLIC_TRIES:-120}   # le nom d'un nouvel appareil met jusqu'à 10 minutes à être connu partout

die() { echo "install : $1" >&2; exit 1; }
ts() { tailscale --socket=/run/tailscale-jeux/tailscaled.sock "$@"; }
liens() {   # liens nouvelle|ancienne [slug...]
  [ -f "$KALYOS_DB" ] || { echo "  $KALYOS_DB absent : change les liens depuis l'admin de Kalyos"; return; }
  # Script lu sur l'entrée standard : l'utilisateur kalyos n'a pas accès au dossier temporaire du clone.
  runuser -u kalyos -- /usr/bin/node --disable-warning=ExperimentalWarning --input-type=module - "$KALYOS_DB" "$@" < "$HERE/liens.mjs"
}
# Le port 10000 de games, chemin par chemin, sans jamais le fermer en entier.
ancien_port() {   # ancien_port renvoi|jeux
  local jeu port
  for jeu in deep-sweep:8793 octorail:8794 tuer-hier:8795; do
    port=${jeu#*:} jeu=${jeu%:*}
    if [ "$1" = jeux ]; then timeout 60 tailscale funnel --bg --https=10000 --set-path "/$jeu" "http://127.0.0.1:$port/$jeu" > /dev/null || return 1
    elif tailscale serve status --json | grep -q "\"/$jeu\""; then timeout 60 tailscale funnel --https=10000 --set-path "/$jeu" off > /dev/null || return 1; fi
  done
}
caddy_valide() {   # Avec l'utilisateur de Caddy : en root, « validate » créerait des journaux que Caddy ne pourrait plus ouvrir.
  local u
  u=$(systemctl show -p User --value caddy)
  u=${u:-root}
  out=$(runuser -u "$u" -- env HOME="$(getent passwd "$u" | cut -d: -f6)" caddy validate --config "$CADDYFILE" 2>&1) || { tail -n 2 <<< "$out" >&2; return 1; }
}
# Le site : les pages de games renvoient ou non vers la nouvelle adresse, et SITE_URL (liens des e-mails, adresse de référence) suit.
site() {   # site nouvelle|ancienne
  local url=$NOUVELLE avant
  avant=$(mktemp -d)
  cp -p "$PORTAIL" "$avant/portail"; cp -p "$KALYOS_ENV" "$avant/env"
  if [ "$1" = nouvelle ]; then install -m 644 "$HERE/../kalyos-funnel.caddy" "$PORTAIL"
  else url=https://games.$DOMAINE; sed '/# renvoi : début/,/# renvoi : fin/d' "$HERE/../kalyos-funnel.caddy" > "$PORTAIL"; fi
  { grep -v '^SITE_URL=' "$avant/env"; echo "SITE_URL=$url"; } > "$KALYOS_ENV"   # réécrit sur place : propriétaire et droits gardés
  if caddy_valide && { cmp -s "$avant/env" "$KALYOS_ENV" || systemctl restart kalyos; } && kalyos_repond && systemctl reload caddy; then rm -r "$avant"; return; fi
  cp -p "$avant/portail" "$PORTAIL"; cp -p "$avant/env" "$KALYOS_ENV"
  rm -r "$avant"
  systemctl restart kalyos || true
  systemctl reload caddy || true
  return 1
}
kalyos_repond() { local _; for _ in $(seq 1 "${KALYOS_TRIES:-60}"); do curl -fs -m 5 -o /dev/null http://127.0.0.1:3100/ && return; sleep 1; done; echo "  Kalyos ne répond pas (journalctl -u kalyos -n 20)" >&2; return 1; }
racine() { timeout 60 tailscale funnel --bg --https=10000 "http://127.0.0.1:$1" > /dev/null; }
ip_publique() {
  curl -fs -m 10 -H 'accept: application/dns-json' "https://1.1.1.1/dns-query?name=$NOM.$DOMAINE&type=A" 2> /dev/null \
    | /usr/bin/node -p '(JSON.parse(require("fs").readFileSync(0, "utf8")).Answer ?? []).findLast((a) => a.type === 1)?.data ?? ""' 2> /dev/null || true
}
# Chaque jeu répond-il bien à cette adresse ? Le contenu est vérifié, pas seulement le code : sans « Accept: text/html », ni page
# d'attente ni redirection (jeux.caddy).
repond() {   # repond <adresse de Ghostline> <adresse des autres jeux> [options de curl]
  local g=$1 a=$2; shift 2
  curl -fs -m 10 "$@" "$g/api/info" 2> /dev/null | grep -q '"ok":true' || { echo ghostline; return 1; }
  [[ $(curl -fs -m 10 "$@" "$a/deep-sweep/" 2> /dev/null) == *'<title>Deep Sweep</title>'* ]] || { echo deep-sweep; return 1; }
  [[ $(curl -fs -m 10 "$@" "$a/octorail/" 2> /dev/null) == *'<title>OCTORAIL'* ]] || { echo octorail; return 1; }
  curl -fs -m 10 "$@" "$a/tuer-hier/api/info" 2> /dev/null | grep -q '"jeu":"tuer-hier"' || { echo tuer-hier; return 1; }
  [[ $(curl -fs -m 10 "$@" "$a/" 2> /dev/null) == *'<title>Kalyos</title>'* ]] || { echo "le site Kalyos"; return 1; }
}

[ "$(id -u)" = 0 ] || die "à lancer avec sudo"
[ -x /usr/bin/node ] || die "/usr/bin/node introuvable"
for c in curl caddy tailscale; do command -v "$c" > /dev/null || die "$c introuvable"; done
[ -x /usr/sbin/tailscaled ] || die "/usr/sbin/tailscaled introuvable"
systemctl --quiet is-active caddy || die "Caddy est arrêté (systemctl status caddy)"

for f in "$PORTAIL" "$KALYOS_ENV"; do [ -f "$f" ] || die "$f introuvable (../README.md, « Installation »)"; done

if [ "${1:-}" = --retour-site ]; then
  site ancienne || die "retour impossible : état précédent remis"
  echo "Fait. Le site Kalyos est de nouveau à https://games.$DOMAINE (chacun s'y reconnecte) ; les jeux restent à $NOUVELLE."
  exit 0
fi
if [ "${1:-}" = --retour ]; then
  echo "Retour aux anciennes adresses (https://games.$DOMAINE et $ANCIENNE)"
  site ancienne || die "retour du site impossible : état précédent remis"
  # Les cartes d'abord, puis les sous-dossiers, puis la racine : à aucun moment un lien ne mène nulle part.
  liens ancienne
  ancien_port jeux && racine 8792 || die "Tailscale a refusé (tailscale funnel status)"
  rm -f "$CADDY_SITE" && systemctl reload caddy
  systemctl disable -q --now tailscale-jeux 2> /dev/null || true
  echo "Fait. L'appareil « $NOM » reste dans la liste de Tailscale : https://login.tailscale.com/admin/machines"
  exit 0
fi
[ $# = 0 ] || die "option inconnue : $1"

grep -qE '^\s*import\s+(/etc/caddy/)?sites/\*(\.caddy)?\s*$' "$CADDYFILE" || die "$CADDYFILE n'importe pas sites/*.caddy"
for port in 8796 8797; do
  if [ ! -f "$CADDY_SITE" ] && (exec 3<> "/dev/tcp/127.0.0.1/$port") 2> /dev/null; then die "le port $port est déjà pris (sudo ss -ltnp | grep $port)"; fi
done

echo "1/6 Routage dans Caddy ($CADDY_SITE)"
install -d -m 755 "$FICHIERS" "$FICHIERS/demenagement"
install -m 644 "$HERE"/demenagement/* "$FICHIERS/demenagement/"
before=$(mktemp -d)
[ ! -f "$CADDY_SITE" ] || cp "$CADDY_SITE" "$before/"
restore() { if [ -f "$before/jeux.caddy" ]; then install -m 644 "$before/jeux.caddy" "$CADDY_SITE"; else rm -f "$CADDY_SITE"; fi; }
trap restore EXIT
install -m 644 "$HERE/jeux.caddy" "$CADDY_SITE"
caddy_valide || die "configuration Caddy refusée : état précédent remis, Caddy n'a pas été touché"
systemctl reload caddy || { restore; systemctl reload caddy || true; die "Caddy n'a pas pu charger le site : état précédent remis (journalctl -u caddy -n 20)"; }
for _ in $(seq 1 20); do (exec 3<> /dev/tcp/127.0.0.1/8797) 2> /dev/null && break; sleep .5; done
absent=$(repond http://127.0.0.1:8796/ghostline http://127.0.0.1:8796) || { restore; systemctl reload caddy; die "$absent ne répond pas à travers Caddy : état précédent remis"; }
trap - EXIT
rm -r "$before"

echo "2/6 Appareil Tailscale « $NOM »"
# Relancé seulement s'il a changé ou s'il est arrêté : un redémarrage coupe les parties en cours de tous les jeux.
if ! cmp -s "$HERE/tailscale-jeux.service" /etc/systemd/system/tailscale-jeux.service; then
  install -m 644 "$HERE/tailscale-jeux.service" /etc/systemd/system/
  systemctl daemon-reload
  systemctl stop tailscale-jeux
fi
systemctl enable -q tailscale-jeux
systemctl start tailscale-jeux || die "le deuxième Tailscale ne démarre pas (journalctl -u tailscale-jeux -n 20)"
etat() { ts status --json 2> /dev/null | /usr/bin/node -p 'const s = JSON.parse(require("fs").readFileSync(0, "utf8")); s[process.argv[1]] ?? s.Self?.[process.argv[1]] ?? ""' "$1"; }
for _ in $(seq 1 15); do case $(etat BackendState) in Running | NeedsLogin | Stopped) break ;; esac; sleep 1; done
if [ "$(etat BackendState)" != Running ]; then
  echo "  Ouvre le lien ci-dessous et valide avec le compte Tailscale du serveur (10 minutes) :"
  ts up --hostname="$NOM" --accept-dns=false --timeout=10m || die "appareil non validé à temps : relance la même commande. L'ancienne adresse n'a pas changé"
fi
nom=$(etat DNSName)
if [ "$nom" != "$NOM.$DOMAINE." ]; then   # validé sous un autre nom : renommé, puis le temps que Tailscale le confirme
  ts set --hostname="$NOM"
  for _ in $(seq 1 "$RENOMMAGE"); do nom=$(etat DNSName); [ "$nom" != "$NOM.$DOMAINE." ] || break; sleep 1; done
fi
[ "$nom" = "$NOM.$DOMAINE." ] || die "l'appareil s'appelle « $nom » au lieu de « $NOM.$DOMAINE. » : renomme-le dans https://login.tailscale.com/admin/machines puis relance. L'ancienne adresse n'a pas changé"

echo "3/6 Adresse publique ($NOUVELLE)"
timeout 120 tailscale --socket=/run/tailscale-jeux/tailscaled.sock funnel --bg http://127.0.0.1:8796 > /dev/null || die "Tailscale a refusé d'ouvrir l'adresse au public. L'ancienne adresse n'a pas changé"
# Par le DNS public, et non par le Tailscale de cette machine : c'est le chemin des joueurs. Le premier certificat prend une minute.
public= absent=
for _ in $(seq 1 "$ESSAIS"); do
  ip=${JEUX_PUBLIC_IP:-$(ip_publique)}
  if [ -n "$ip" ] && absent=$(repond "$NOUVELLE/ghostline" "$NOUVELLE" --resolve "$NOM.$DOMAINE:443:$ip"); then public=oui; break; fi
  sleep 5
done
[ "$public" = oui ] || die "$NOUVELLE ne répond pas encore depuis Internet (${absent:-nom inconnu du DNS public}) : relance la même commande dans quelques minutes. L'ancienne adresse n'a pas changé"

echo "4/6 L'ancienne adresse renvoie vers la nouvelle"
# La racine d'abord : pendant le retrait des sous-dossiers, chaque chemin garde une réponse.
racine 8797 && ancien_port renvoi || die "Tailscale a refusé (tailscale funnel status) ; retour en arrière : --retour"

echo "5/6 Cartes sur l'accueil de Kalyos"
cartes=(ghostline deep-sweep octorail tuer-hier)
# Lumiraw vient d'un autre dépôt : sa carte ne change qu'une fois son site construit pour cette adresse.
if [[ $(curl -fs -m 10 http://127.0.0.1:8796/lumiraw/ 2> /dev/null) == *'<title>Lumiraw'* ]]; then cartes+=(lumiraw)
else echo "  lumiraw : pas encore construit pour $NOUVELLE/lumiraw/, sa carte garde son lien (relance ensuite)"; fi
liens nouvelle "${cartes[@]}"

echo "6/6 Le site Kalyos (https://games.$DOMAINE renvoie vers $NOUVELLE)"
site nouvelle || die "état précédent remis : le site reste à https://games.$DOMAINE, les jeux sont à $NOUVELLE"

echo
echo "Kalyos et les jeux sont à leur nouvelle adresse : $NOUVELLE/"
expire=$(etat KeyExpiry)
[ -z "$expire" ] || echo "À faire une fois : https://login.tailscale.com/admin/machines, appareil « $NOM », menu « … », « Disable key expiry ». Sinon l'adresse s'arrêtera le ${expire%%T*}."
