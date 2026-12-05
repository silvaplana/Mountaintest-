"""🚵 ⑂ Base des chemins OSM du VPS (Seb, 2/12) : le relais répond aux « types de chemin » sans Overpass.

Chaque semaine (installer-chemins.sh) : télécharge les extraits régionaux de Geofabrik, n'en garde que les
voies (highway) et les GR avec `osmium tags-filter`, puis range chaque voie (étiquettes utiles, nœuds et
coordonnées) dans une base SQLite avec un index spatial R*Tree. La base remplace l'ancienne d'un coup.
Données © contributeurs OpenStreetMap, licence ODbL.

Lancé dans un conteneur Debian (osmium-tool + python3-pyosmium) : python3 /app/chemins_osm.py
"""
import array
import json
import os
import sqlite3
import subprocess
import sys
import time
import urllib.request

import osmium

DOSSIER = os.environ.get("RELAIS_DOSSIER", "/data")
OSM = os.path.join(DOSSIER, "osm")
BASE = os.path.join(OSM, "chemins.sqlite")
# Régions Geofabrik (ajouter un massif = ajouter une ligne, ex. "europe/switzerland").
REGIONS = os.environ.get("CHEMINS_REGIONS", "europe/france/provence-alpes-cote-d-azur europe/france/rhone-alpes").split()
# Étiquettes lues par l'appli (wayType et usefulWay de capacitor/src/trails/).
GARDER = ("highway", "surface", "tracktype", "bicycle", "mtb:scale", "sac_scale", "trail_visibility",
          "area", "service", "footway", "access")
SANS_INTERET = {"proposed", "construction", "abandoned", "razed", "disused", "platform", "bus_stop", "elevator",
                "corridor", "raceway", "rest_area", "services"}


class Lecteur(osmium.SimpleHandler):
    def __init__(self, db):
        super().__init__()
        self.db, self.voies, self.gr = db, [], []
        self.n = 0
        self.cadre = None  # étendue des voies lues pour la région en cours (s, w, n, e)

    def way(self, w):
        hw = w.tags.get("highway")
        if not hw or hw in SANS_INTERET or len(w.nodes) < 2:
            return
        ids, xy = array.array("q"), array.array("i")
        lons, lats = [], []
        for nd in w.nodes:
            if not nd.location.valid():
                continue
            ids.append(nd.ref)
            x, y = nd.location.x, nd.location.y  # degrés × 1e7
            xy.extend((x, y))
            lons.append(x)
            lats.append(y)
        if len(ids) < 2:
            return
        tags = {k: w.tags.get(k) for k in GARDER if k in w.tags}
        s_, w_, n_, e_ = min(lats) / 1e7, min(lons) / 1e7, max(lats) / 1e7, max(lons) / 1e7
        c = self.cadre
        self.cadre = (s_, w_, n_, e_) if c is None else (min(c[0], s_), min(c[1], w_), max(c[2], n_), max(c[3], e_))
        self.voies.append((w.id, json.dumps(tags, separators=(",", ":")), ids.tobytes(), xy.tobytes(),
                           min(lats) / 1e7, max(lats) / 1e7, min(lons) / 1e7, max(lons) / 1e7))
        if len(self.voies) >= 20_000:
            self.vider()

    def relation(self, r):
        t = r.tags
        if t.get("route") in ("hiking", "foot") and t.get("network") in ("iwn", "nwn", "rwn"):
            self.db.execute("INSERT OR REPLACE INTO rels VALUES (?, ?)",
                            (r.id, json.dumps({k: v for k, v in ((x.k, x.v) for x in t) if k in ("route", "network", "name", "ref")})))
            self.db.executemany("INSERT OR IGNORE INTO gr VALUES (?, ?)", [(r.id, m.ref) for m in r.members if m.type == "w"])

    def vider(self):
        # Une voie à cheval sur deux régions arrive deux fois : la seconde remplace la première.
        self.db.executemany("INSERT OR REPLACE INTO ways VALUES (?, ?, ?, ?)", [v[:4] for v in self.voies])
        self.db.executemany("DELETE FROM idx WHERE id = ?", [(v[0],) for v in self.voies])
        self.db.executemany("INSERT INTO idx VALUES (?, ?, ?, ?, ?)", [(v[0], *v[4:]) for v in self.voies])
        self.n += len(self.voies)
        self.voies = []


def telecharger(region: str) -> str:
    url = f"https://download.geofabrik.de/{region}-latest.osm.pbf"
    dest = os.path.join(OSM, region.replace("/", "_") + ".osm.pbf")
    req = urllib.request.Request(url, headers={"User-Agent": "MountainBuddies/1.0 (base des chemins du VPS)"})
    with urllib.request.urlopen(req, timeout=120) as r, open(dest + ".part", "wb") as f:
        while bloc := r.read(1 << 20):
            f.write(bloc)
    os.replace(dest + ".part", dest)
    return dest


def main():
    os.makedirs(OSM, exist_ok=True)
    tmp = BASE + ".neuve"
    if os.path.exists(tmp):
        os.remove(tmp)
    db = sqlite3.connect(tmp)
    db.executescript("""
        PRAGMA journal_mode=OFF; PRAGMA synchronous=OFF;
        CREATE TABLE ways (id INTEGER PRIMARY KEY, tags TEXT, nodes BLOB, xy BLOB);
        CREATE VIRTUAL TABLE idx USING rtree(id, minlat, maxlat, minlon, maxlon);
        CREATE TABLE rels (id INTEGER PRIMARY KEY, tags TEXT);
        CREATE TABLE gr (rel INTEGER, way INTEGER, UNIQUE (rel, way));
        CREATE TABLE regions (nom TEXT, s REAL, w REAL, n REAL, e REAL, date TEXT);
    """)
    lecteur = Lecteur(db)
    for region in REGIONS:
        t0 = time.time()
        pbf = telecharger(region)
        filtre = pbf.replace(".osm.pbf", "-chemins.osm.pbf")
        # Les voies, les GR et leurs nœuds (osmium ajoute lui-même les nœuds et voies référencés).
        subprocess.run(["osmium", "tags-filter", "--overwrite", "-o", filtre, pbf,
                        "w/highway", "r/route=hiking,foot"], check=True)
        h = osmium.io.Reader(pbf, osmium.osm.osm_entity_bits.NOTHING).header()
        date = h.get("osmosis_replication_timestamp") or time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(os.path.getmtime(pbf)))
        os.remove(pbf)
        # Index des nœuds dans un fichier : peu de mémoire vive, même sur un petit VPS.
        noeuds = os.path.join(OSM, "noeuds.idx")
        lecteur.cadre = None
        lecteur.apply_file(filtre, locations=True, idx=f"sparse_file_array,{noeuds}")
        os.remove(noeuds)
        lecteur.vider()
        os.remove(filtre)
        if lecteur.cadre:  # la région couvre l'étendue de ses voies
            db.execute("INSERT INTO regions VALUES (?, ?, ?, ?, ?, ?)", (region, *lecteur.cadre, date))
        db.commit()
        print(f"{region} : {lecteur.n} voies au total, {time.time() - t0:.0f} s", flush=True)
    db.execute("CREATE INDEX gr_way ON gr(way)")
    db.commit()
    db.execute("VACUUM")
    db.close()
    os.replace(tmp, BASE)
    print(f"Base des chemins prête : {os.path.getsize(BASE) / 1e6:.0f} Mo, {lecteur.n} voies.", flush=True)


if __name__ == "__main__":
    try:
        main()
    except Exception as ex:  # noqa: BLE001
        print(f"Échec : {ex}", file=sys.stderr)
        sys.exit(1)
