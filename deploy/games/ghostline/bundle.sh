#!/bin/bash
# Prépare la version de Ghostline que le serveur games récupère : bundle.sh <dossier de sortie>
# Un dépôt git d'un seul commit, sur la branche ghostline-games, avec les seuls fichiers utiles (aucun build, aucune
# dépendance). Utilisé par .github/workflows/ghostline-games.yml et par test-install.sh.
set -euo pipefail
OUT=${1:?dossier de sortie}
GAME=$(cd "$(dirname "$0")/../../../jeux/ghostline" && pwd)
mkdir -p "$OUT"
cp -r "$GAME/server.js" "$GAME/package.json" "$GAME/README.md" "$GAME/public" "$OUT/"
cd "$OUT"
git init -q -b ghostline-games
git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git add -A -f .
git commit -q -m "Ghostline $(node -p 'require("./package.json").version') pour games, depuis ${GITHUB_SHA:-une copie locale}"
