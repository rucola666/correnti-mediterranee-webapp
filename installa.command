#!/bin/bash
# Correnti Mediterranee: installazione con doppio clic (macOS)
# Installa Node.js in una cartella locale (.node/) se manca, poi tutte le dipendenze.
# Non serve la password di amministratore e non modifica il sistema.
set -e
cd "$(dirname "$0")"
NODE_MAJOR=24          # versione LTS fissata per tutto il laboratorio

echo "== Correnti Mediterranee: installazione =="

usa_node_di_sistema() {
  command -v node >/dev/null 2>&1 || return 1
  local v; v=$(node -p 'process.versions.node.split(".")[0]')
  [ "$v" -ge "$NODE_MAJOR" ]
}

if usa_node_di_sistema; then
  echo "Node.js già presente: $(node -v)"
else
  if [ ! -x .node/bin/node ]; then
    ARCH=$(uname -m); [ "$ARCH" = "x86_64" ] && ARCH=x64
    BASE="https://nodejs.org/dist/latest-v${NODE_MAJOR}.x"
    echo "Scarico Node.js ${NODE_MAJOR} per macOS ($ARCH)…"
    SUMS=$(curl -fsSL "$BASE/SHASUMS256.txt")
    FILE=$(echo "$SUMS" | awk '{print $2}' | grep "darwin-${ARCH}.tar.gz$")
    curl -fL --progress-bar "$BASE/$FILE" -o "/tmp/$FILE"
    echo "$SUMS" | grep " $FILE\$" | (cd /tmp && shasum -a 256 -c -) || { echo "Download corrotto, riprova."; exit 1; }
    rm -rf .node && mkdir .node
    tar xzf "/tmp/$FILE" -C .node --strip-components 1
    rm "/tmp/$FILE"
  fi
  export PATH="$PWD/.node/bin:$PATH"
  echo "Node.js locale: $(node -v)"
fi

echo "Installo le dipendenze (può richiedere qualche minuto)…"
npm ci --no-audit --no-fund
mkdir -p archivio/in-arrivo archivio/registrati

echo
echo "Fatto. Per aprire l'archivio fai doppio clic su avvia.command"
# senza terminale (es. GitHub Actions) non aspetta un tasto
[ -t 0 ] && read -n 1 -s -r -p "Premi un tasto per chiudere."
exit 0
