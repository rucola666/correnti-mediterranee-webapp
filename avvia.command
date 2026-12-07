#!/bin/bash
# Correnti Mediterranee: avvio con doppio clic (macOS)
cd "$(dirname "$0")"
# Pacchetto scaricato da internet: toglie la quarantena macOS dalla cartella (una volta sola)
if [ ! -f .sbloccato ]; then xattr -dr com.apple.quarantine . 2>/dev/null; touch .sbloccato; fi
[ -x .node/bin/node ] && export PATH="$PWD/.node/bin:$PATH"
command -v node >/dev/null 2>&1 && [ -d node_modules ] || { echo "Prima fai doppio clic su installa.command"; [ -t 0 ] && read -n 1 -s -r; exit 1; }
echo "Archivio in avvio (chiudi questa finestra per fermarlo)"
# Il server apre da solo il browser (Chrome o Edge se ci sono) sulla porta giusta
CM_APRI=1 npm start
