#!/usr/bin/env bash
# 🥾 🚵 🚴 ⛷ Itinéraires balisés OSM de toute la France (GR, GR de Pays, PR, VTT, vélo, ski de rando). À lancer une fois :
#   bash ~/mountainbuddies/www/ia/installer-balises.sh
# Fabrique la base tout de suite (30 à 60 min : l'extrait France pèse ~4,5 Go), puis chaque lundi à 5 h. Relançable sans risque.
# Prérequis : le relais (installer-ia.sh) déjà installé. Place : ~6 Go pendant la fabrication, quelques centaines de Mo ensuite.
set -euo pipefail
M="$HOME/mountainbuddies"
[ -f "$M/www/ia/balises_osm.py" ] || { echo "Le fichier ia/balises_osm.py n'est pas encore sur le VPS : réessaie dans 5 minutes."; exit 1; }
mkdir -p "$M/ia-data/osm"
echo "Place libre : $(df -h "$M/ia-data" | awk 'NR==2 {print $4}')"

cat > "$M/balises-osm.sh" <<'MAJ'
#!/bin/sh
# Refait la base des itinéraires balisés (Geofabrik → osmium → SQLite), dans un conteneur jetable, à faible priorité.
M="$HOME/mountainbuddies"
exec nice -n 15 docker run --rm --name mb-balises -v "$M/www/ia:/app:ro" -v "$M/ia-data:/data" debian:bookworm-slim \
  sh -c "apt-get update -qq && apt-get install -y -qq --no-install-recommends osmium-tool python3-pyosmium ca-certificates >/dev/null && python3 /app/balises_osm.py"
MAJ
chmod +x "$M/balises-osm.sh"
(crontab -l 2>/dev/null | grep -v 'mountainbuddies/balises-osm.sh'; echo "0 5 * * 1 $M/balises-osm.sh >> $M/ia-data/osm/journal-balises.txt 2>&1") | crontab -

echo "Fabrication de la base des itinéraires balisés (30 à 60 min)…"
"$M/balises-osm.sh" 2>&1 | tee -a "$M/ia-data/osm/journal-balises.txt"
echo "Terminé. Place prise : $(du -h "$M/ia-data/osm/balises.sqlite" | cut -f1). Mise à jour chaque lundi à 5 h."
