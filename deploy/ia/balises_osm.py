"""🥾 🚵 🚴 ⛷ Itinéraires balisés d'OpenStreetMap pour toute la France (Seb, 4/12) : GR, GR de Pays, PR, VTT, vélo, ski de rando.

Chaque semaine (installer-balises.sh) : télécharge l'extrait France de Geofabrik, n'en garde que les itinéraires
(relations route=hiking|foot|mtb|bicycle|ski|piste et voies piste:type=skitour) avec `osmium tags-filter`, puis range
dans une base SQLite les itinéraires, l'ordre de leurs voies et le tracé de chaque voie, avec des index spatiaux R*Tree.
Contrairement à la base des chemins (chemins_osm.py, tous les chemins de 2 régions), seules les voies des itinéraires
sont gardées : la base reste petite pour toute la France. Elle remplace l'ancienne d'un coup.
Données © contributeurs OpenStreetMap, licence ODbL.

Lancé dans un conteneur Debian (osmium-tool + python3-pyosmium) : python3 /app/balises_osm.py
"""
import array
import json
import math
import os
import sqlite3
import subprocess
import sys
import time
import urllib.request

import osmium

DOSSIER = os.environ.get("RELAIS_DOSSIER", "/data")
OSM = os.path.join(DOSSIER, "osm")
BASE = os.path.join(OSM, "balises.sqlite")
REGIONS = os.environ.get("BALISES_REGIONS", "europe/france").split()
# Étiquettes gardées pour la liste et la fiche.
GARDER = ("name", "ref", "network", "osmc:symbol", "colour", "description", "operator", "website", "roundtrip",
          "from", "to", "distance", "piste:type", "piste:difficulty")

# Niveau du réseau : 1 = GR ou grand itinéraire, 2 = GR de Pays ou régional, 3 = PR, boucle ou local.
NIVEAU = {"iwn": 1, "nwn": 1, "icn": 1, "ncn": 1, "rwn": 2, "rcn": 2}


def activite(t) -> str | None:
    """Activité d'un itinéraire d'après ses étiquettes OSM, ou None s'il n'est pas pour nous."""
    route, piste = t.get("route"), t.get("piste:type")
    if t.get("state") == "proposed":
        return None
    if route in ("hiking", "foot"):
        return "rando"
    if route == "mtb":
        return "vtt"
    if route == "bicycle":
        return "velo"
    if route in ("ski", "piste") and piste == "skitour":
        return "ski"
    return None


def longueur(xy) -> float:
    """Longueur en mètres d'une voie (coordonnées × 1e7, à plat : précis à mieux que 0,1 % sur quelques km)."""
    m = 0.0
    for k in range(2, len(xy), 2):
        la = (xy[k + 1] + xy[k - 1]) / 2e7
        dx = (xy[k] - xy[k - 2]) / 1e7 * 111_320 * math.cos(math.radians(la))
        dy = (xy[k + 1] - xy[k - 1]) / 1e7 * 111_320
        m += math.hypot(dx, dy)
    return m


class Lecteur(osmium.SimpleHandler):
    """Un seul passage : nœuds, puis voies (tracés rangés), puis relations (itinéraires et ordre de leurs voies)."""

    def __init__(self, db):
        super().__init__()
        self.db, self.voies, self.n_voies, self.n_iti = db, [], 0, 0

    def way(self, w):
        xy, lats, lons = array.array("i"), [], []
        for nd in w.nodes:
            if nd.location.valid():
                x, y = nd.location.x, nd.location.y
                xy.extend((x, y))
                lons.append(x)
                lats.append(y)
        if len(xy) < 4:
            return
        self.voies.append((w.id, xy.tobytes(), longueur(xy), min(lats) / 1e7, max(lats) / 1e7, min(lons) / 1e7, max(lons) / 1e7))
        # Ski de rando : beaucoup d'itinéraires sont une simple voie nommée, sans relation.
        if w.tags.get("piste:type") == "skitour" and w.tags.get("name"):
            self.iti(-w.id, "ski", w.tags, [w.id])
        if len(self.voies) >= 20_000:
            self.vider()

    def relation(self, r):
        act = activite(r.tags)
        if act:
            self.iti(r.id, act, r.tags, [m.ref for m in r.members if m.type == "w"])

    def iti(self, i, act, t, voies):
        if not voies:
            return
        tags = {k: t.get(k) for k in GARDER if k in t}
        self.db.execute("INSERT OR REPLACE INTO iti VALUES (?, ?, ?, ?)", (i, act, NIVEAU.get(t.get("network"), 3),
                                                                          json.dumps(tags, ensure_ascii=False, separators=(",", ":"))))
        self.db.executemany("INSERT OR IGNORE INTO membres VALUES (?, ?, ?)", [(i, k, v) for k, v in enumerate(voies)])
        self.n_iti += 1

    def vider(self):
        self.db.executemany("INSERT OR REPLACE INTO voies VALUES (?, ?, ?)", [v[:3] for v in self.voies])
        self.db.executemany("DELETE FROM voies_idx WHERE id = ?", [(v[0],) for v in self.voies])
        self.db.executemany("INSERT INTO voies_idx VALUES (?, ?, ?, ?, ?)", [(v[0], *v[3:]) for v in self.voies])
        self.n_voies += len(self.voies)
        self.voies = []


def telecharger(region: str) -> str:
    url = f"https://download.geofabrik.de/{region}-latest.osm.pbf"
    dest = os.path.join(OSM, "balises_" + region.replace("/", "_") + ".osm.pbf")
    req = urllib.request.Request(url, headers={"User-Agent": "MountainBuddies/1.0 (itinéraires balisés du VPS)"})
    with urllib.request.urlopen(req, timeout=120) as r, open(dest + ".part", "wb") as f:
        while bloc := r.read(1 << 20):
            f.write(bloc)
    os.replace(dest + ".part", dest)
    return dest


def creer(chemin: str) -> sqlite3.Connection:
    db = sqlite3.connect(chemin)
    db.executescript("""
        PRAGMA journal_mode=OFF; PRAGMA synchronous=OFF;
        CREATE TABLE iti (id INTEGER PRIMARY KEY, act TEXT, niveau INTEGER, tags TEXT);
        CREATE TABLE membres (iti INTEGER, pos INTEGER, voie INTEGER, UNIQUE (iti, pos));
        CREATE TABLE voies (id INTEGER PRIMARY KEY, xy BLOB, m REAL);
        CREATE VIRTUAL TABLE voies_idx USING rtree(id, minlat, maxlat, minlon, maxlon);
        CREATE TABLE regions (nom TEXT, date TEXT);
    """)
    return db


def finir(db: sqlite3.Connection):
    """Index des voies → itinéraires, longueur de chaque itinéraire ; on oublie ceux dont aucune voie n'est connue."""
    db.executescript("""
        CREATE INDEX membres_voie ON membres(voie);
        CREATE TABLE longueurs AS SELECT m.iti AS id, SUM(v.m) AS m FROM (SELECT DISTINCT iti, voie FROM membres) m
          JOIN voies v ON v.id = m.voie GROUP BY m.iti;
        DELETE FROM iti WHERE id NOT IN (SELECT id FROM longueurs);
        CREATE UNIQUE INDEX longueurs_id ON longueurs(id);
    """)
    db.commit()


def main():
    os.makedirs(OSM, exist_ok=True)
    tmp = BASE + ".neuve"
    if os.path.exists(tmp):
        os.remove(tmp)
    db = creer(tmp)
    lecteur = Lecteur(db)
    for region in REGIONS:
        t0 = time.time()
        pbf = telecharger(region)
        filtre = pbf.replace(".osm.pbf", "-iti.osm.pbf")
        # Les itinéraires, puis leurs voies et nœuds (osmium ajoute lui-même les membres référencés).
        subprocess.run(["osmium", "tags-filter", "--overwrite", "-o", filtre, pbf,
                        "r/route=hiking,foot,mtb,bicycle,ski,piste", "w/piste:type=skitour"], check=True)
        h = osmium.io.Reader(pbf, osmium.osm.osm_entity_bits.NOTHING).header()
        date = h.get("osmosis_replication_timestamp") or time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(os.path.getmtime(pbf)))
        os.remove(pbf)
        noeuds = os.path.join(OSM, "balises-noeuds.idx")
        lecteur.apply_file(filtre, locations=True, idx=f"sparse_file_array,{noeuds}")
        os.remove(noeuds)
        lecteur.vider()
        os.remove(filtre)
        db.execute("INSERT INTO regions VALUES (?, ?)", (region, date))
        db.commit()
        print(f"{region} : {lecteur.n_iti} itinéraires, {lecteur.n_voies} voies au total, {time.time() - t0:.0f} s", flush=True)
    finir(db)
    db.execute("VACUUM")
    db.close()
    os.replace(tmp, BASE)
    print(f"Base des itinéraires balisés prête : {os.path.getsize(BASE) / 1e6:.0f} Mo.", flush=True)
    # Combien d'itinéraires par activité et par niveau (Seb, 4/12 : « tu m'en as rajouté combien ? »).
    db = sqlite3.connect(BASE)
    noms = {1: "GR / grands itinéraires", 2: "GR de Pays / régionaux", 3: "PR / locaux"}
    for act, niveau, n, m in db.execute("SELECT i.act, i.niveau, COUNT(*), SUM(l.m) FROM iti i JOIN longueurs l ON l.id = i.id "
                                        "GROUP BY i.act, i.niveau ORDER BY i.act, i.niveau"):
        print(f"  {act:6} {noms[niveau]:24} {n:7} itinéraires, {m / 1000:9.0f} km", flush=True)
    db.close()


if __name__ == "__main__":
    try:
        main()
    except Exception as ex:  # noqa: BLE001
        print(f"Échec : {ex}", file=sys.stderr)
        sys.exit(1)
