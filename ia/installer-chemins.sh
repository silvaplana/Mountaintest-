#!/usr/bin/env bash
# 🚵 ⑂ Base des chemins OSM du VPS (types de chemin et carrefours sans Overpass). À lancer une fois :
#   bash ~/mountainbuddies/www/ia/installer-chemins.sh
# Fabrique la base tout de suite (10 à 30 min), puis chaque lundi à 4 h. Relançable sans risque.
# Prérequis : le relais (installer-ia.sh) déjà installé. Place : ~2 Go pendant la fabrication, moins ensuite.
set -euo pipefail
M="$HOME/mountainbuddies"
[ -f "$M/www/ia/chemins_osm.py" ] || { echo "Le fichier ia/chemins_osm.py n'est pas encore sur le VPS : réessaie dans 5 minutes."; exit 1; }
mkdir -p "$M/ia-data/osm"
echo "Place libre : $(df -h "$M/ia-data" | awk 'NR==2 {print $4}')"

cat > "$M/chemins-osm.sh" <<'MAJ'
#!/bin/sh
# Refait la base des chemins (Geofabrik → osmium → SQLite), dans un conteneur jetable, à faible priorité.
M="$HOME/mountainbuddies"
exec nice -n 15 docker run --rm --name mb-chemins -v "$M/www/ia:/app:ro" -v "$M/ia-data:/data" debian:bookworm-slim \
  sh -c "apt-get update -qq && apt-get install -y -qq --no-install-recommends osmium-tool python3-pyosmium ca-certificates >/dev/null && python3 /app/chemins_osm.py"
MAJ
chmod +x "$M/chemins-osm.sh"
(crontab -l 2>/dev/null | grep -v 'mountainbuddies/chemins-osm.sh'; echo "0 4 * * 1 $M/chemins-osm.sh >> $M/ia-data/osm/journal.txt 2>&1") | crontab -

echo "Fabrication de la base des chemins (10 à 30 min)…"
"$M/chemins-osm.sh" 2>&1 | tee -a "$M/ia-data/osm/journal.txt"
echo "Terminé. Place prise : $(du -h "$M/ia-data/osm/chemins.sqlite" | cut -f1). Mise à jour chaque lundi à 4 h."
