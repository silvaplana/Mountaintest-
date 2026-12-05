"""Carte « Soleil » (Seb, 5/12) : soleil reçu par jour en chaque point, mois par mois, avec les ombres du relief.
Calculée une fois ici, sur le VPS, puis servie en tuiles comme les pentes (/api/soleil/<mesure>/<mois>/z/x/y.png).

Deux mesures (Seb : comme la case « intensité » de CalTopo) :
- énergie : soleil direct reçu, en « minutes de plein soleil » (soleil haut, reçu de face) : somme, pas à pas, de
  cos(incidence) × atténuation de l'air (masse d'air, transparence 0,75), là où le point est au soleil ;
- durée : minutes où le point est au soleil (ni ombre propre, ni ombre portée).
Le soleil d'une journée ne dépend (à peu près) que de sa déclinaison : on calcule 7 journées de déclinaison −23,4° à
+23,4° (pas de 10 min), et chaque mois (son 15) est interpolé entre les deux journées qui l'encadrent.

Tuile PNG 256 × 256 en niveaux de gris : 0 = pas de données, sinon 1 + minutes / 15 (au quart d'heure près).
Même découpage Web Mercator que le relief IGN des Ombres (RGE ALTI, data.geopf.fr), zoom 13 (≈ 13 m) puis 12 à 10
par moyenne. Zoom 13 plutôt que 14 (Seb, 5/12 : VPS à 2 cœurs, 29 Go libres) : 4 fois moins de calcul et de place
(≈ 240 Ko par tuile pour 12 mois × 2 mesures, ≈ 1,5 Go pour les Alpes et les Pyrénées) ; les heures exactes d'un
point sont calculées sur le téléphone. Le calcul des ombres reprend celui du téléphone (capacitor/src/shade/shadow.ts) : garder les deux pareils.

Dans un conteneur à part, pas dans mb-api : mb-api redémarre à chaque nouvelle version du serveur (maj-comptes.sh),
ce qui couperait un calcul de plusieurs heures. Un cœur, 2 Go, priorité basse (VPS à 2 cœurs, runner à côté) :

    M=~/mountainbuddies; docker run -d --rm --name mb-soleil --cpus 1 --memory 2g \
      -v $M/www/comptes:/app:ro -v $M/comptes-data:/data -w /app python:3.12-slim \
      sh -c "pip install -q numpy pillow && nice -n 19 python -u soleil.py ecrins"   # ou : alpes pyrenees
    docker logs -f mb-soleil      # avancement (Ctrl+C pour quitter l'affichage, le calcul continue)

Zones : ecrins (≈ 30 min pour essayer), alpes pyrenees (≈ 12 h) ; --bbox ouest,sud,est,nord ; --zones pour la liste.
Relancer la même commande reprend où le calcul s'est arrêté.

Le relief téléchargé est gardé dans /data/soleil-relief (effacé à la fin si --menage).
"""
from __future__ import annotations

import argparse
import io
import math
import os
import sys
import time
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

import numpy as np
from PIL import Image

DOSSIER = Path(os.environ.get("COMPTES_DOSSIER", "/data"))
TUILES = DOSSIER / "soleil"
RELIEF = DOSSIER / "soleil-relief"

TILE = 256
E = 20037508.342789244
ZOOM = 13
ZOOM_MIN = 10
BLOC = 8          # tuiles calculées par bloc (de côté)
MARGE = 2         # tuiles de relief en plus autour (≈ 7 km à z13 ; 3,5 km suffisent : écart moyen mesuré 2 min, 5/12)
PAS_MIN = 10
TAU = 0.75
UNITE_MIN = 15    # une unité de la tuile = un quart d'heure
TOLERANCE_M = 0.5
MESURES = ("energie", "duree")
# Journées calculées : déclinaisons de −23,4° à +23,4° (solstice d'hiver → solstice d'été).
NIVEAUX = ["2026-12-21", "2027-02-05", "2027-02-25", "2027-03-20", "2027-04-13", "2027-05-06", "2027-06-21"]
# Zones (ouest, sud, est, nord). Les massifs servent à essayer ; « alpes » et « pyrenees » couvrent tout.
ZONES = {
    "ecrins": (6.0, 44.70, 6.60, 45.15),
    "queyras": (6.60, 44.55, 7.10, 44.95),
    "mont-blanc": (6.65, 45.75, 7.10, 46.05),
    "vanoise": (6.50, 45.20, 7.20, 45.60),
    "alpes": (5.40, 43.70, 7.75, 46.45),
    "pyrenees": (-1.80, 42.40, 3.20, 43.20),
    "corse": (8.50, 41.60, 9.50, 42.80),
}


# --- Soleil (NOAA, comme capacitor/src/shade/sun.ts) -----------------------------------------------------------------

def soleil(t: datetime, lat: float, lon: float) -> tuple[float, float]:
    """(azimut depuis le nord, hauteur) en degrés, réfraction comprise."""
    rad = math.pi / 180
    jd = t.timestamp() / 86400 + 2440587.5
    tt = (jd - 2451545) / 36525
    l0 = (280.46646 + tt * (36000.76983 + tt * 0.0003032)) % 360
    m = 357.52911 + tt * (35999.05029 - 0.0001537 * tt)
    e = 0.016708634 - tt * (0.000042037 + 0.0000001267 * tt)
    c = (math.sin(m * rad) * (1.914602 - tt * (0.004817 + 0.000014 * tt))
         + math.sin(2 * m * rad) * (0.019993 - 0.000101 * tt) + math.sin(3 * m * rad) * 0.000289)
    omega = 125.04 - 1934.136 * tt
    lam = l0 + c - 0.00569 - 0.00478 * math.sin(omega * rad)
    eps0 = 23 + (26 + (21.448 - tt * (46.815 + tt * (0.00059 - tt * 0.001813))) / 60) / 60
    eps = eps0 + 0.00256 * math.cos(omega * rad)
    decl = math.asin(math.sin(eps * rad) * math.sin(lam * rad))
    y = math.tan(eps / 2 * rad) ** 2
    eot = 4 / rad * (y * math.sin(2 * l0 * rad) - 2 * e * math.sin(m * rad)
                     + 4 * e * y * math.sin(m * rad) * math.cos(2 * l0 * rad)
                     - 0.5 * y * y * math.sin(4 * l0 * rad) - 1.25 * e * e * math.sin(2 * m * rad))
    utc_min = (t.timestamp() / 60) % 1440
    tst = (utc_min + eot + 4 * lon) % 1440
    ha = (tst / 4 - 180) * rad
    phi = lat * rad
    cos_z = math.sin(phi) * math.sin(decl) + math.cos(phi) * math.cos(decl) * math.cos(ha)
    alt = 90 - math.acos(min(1, max(-1, cos_z))) / rad
    if alt > -1:
        alt += 1.02 / math.tan((alt + 10.3 / (alt + 5.11)) * rad) / 60
    az = math.atan2(math.sin(ha), math.cos(ha) * math.sin(phi) - math.tan(decl) * math.cos(phi)) / rad + 180
    return az % 360, alt


def declinaison(jour: str) -> float:
    """Déclinaison du soleil (degrés) à midi UTC ce jour-là."""
    rad = math.pi / 180
    t = datetime.fromisoformat(jour).replace(hour=12, tzinfo=timezone.utc)
    tt = ((t.timestamp() / 86400 + 2440587.5) - 2451545) / 36525
    l0 = (280.46646 + tt * 36000.76983) % 360
    m = 357.52911 + tt * 35999.05029
    c = math.sin(m * rad) * 1.914602 + math.sin(2 * m * rad) * 0.019993
    lam = l0 + c - 0.00569
    return math.asin(math.sin(23.4393 * rad) * math.sin(lam * rad)) / rad


def poids_mois(mois: int) -> list[tuple[int, float]]:
    """Le 15 du mois, entre quelles journées calculées (indice, poids) : interpolation sur la déclinaison."""
    d = declinaison(f"2027-{mois:02d}-15")
    decs = [declinaison(j) for j in NIVEAUX]
    if d <= decs[0]:
        return [(0, 1.0)]
    for k in range(len(decs) - 1):
        if decs[k] <= d <= decs[k + 1]:
            f = (d - decs[k]) / (decs[k + 1] - decs[k])
            return [(k, 1 - f), (k + 1, f)]
    return [(len(decs) - 1, 1.0)]


# --- Ombres (comme capacitor/src/shade/shadow.ts) --------------------------------------------------------------------

def ombre_portee(dem: np.ndarray, cell: float, az_deg: float, alt_deg: float) -> np.ndarray:
    """Vrai là où le relief cache le soleil. Balayage depuis le soleil, une colonne (ou ligne) à la fois."""
    dx, dy = math.sin(math.radians(az_deg)), -math.cos(math.radians(az_deg))
    if abs(dy) > abs(dx):
        # Soleil plutôt au nord ou au sud : même calcul sur la grille transposée.
        return ombre_portee_t(dem.T, cell, dy, dx, alt_deg).T
    return ombre_portee_t(dem, cell, dx, dy, alt_deg)


def ombre_portee_t(dem: np.ndarray, cell: float, dx: float, dy: float, alt_deg: float) -> np.ndarray:
    h, w = dem.shape
    step = 1 if dx > 0 else -1
    f = dy / abs(dx)
    drop = cell * math.hypot(1, f) * math.tan(math.radians(alt_deg))
    yy = np.arange(h) + f
    y0 = np.floor(yy).astype(np.int64)
    t = (yy - y0).astype(np.float32)
    ok = (y0 >= 0) & (y0 + 1 < h)
    y0c = np.clip(y0, 0, h - 2)
    out = np.zeros((h, w), dtype=bool)
    xs = w - 1 if dx > 0 else 0
    prec = dem[:, xs].astype(np.float32)
    for i in range(1, w):
        x = xs - i * step
        g = dem[:, x]
        haut = prec[y0c] * (1 - t) + prec[y0c + 1] * t - drop
        haut[~ok] = -np.inf
        cache = haut > g + TOLERANCE_M
        out[:, x] = cache
        prec = np.where(cache, haut, g)
    return out


def normales(dem: np.ndarray, cell: float) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Normale unitaire du sol (est, nord, haut)."""
    dzdx = np.gradient(dem, cell, axis=1)
    dzdn = -np.gradient(dem, cell, axis=0)
    n = np.sqrt(dzdx * dzdx + dzdn * dzdn + 1)
    return (-dzdx / n).astype(np.float32), (-dzdn / n).astype(np.float32), (1 / n).astype(np.float32)


def energie(dem: np.ndarray, cell: float, lat: float, lon: float, jours: list[str], pas_min: int = PAS_MIN) -> tuple[np.ndarray, np.ndarray]:
    """(minutes de plein soleil, minutes de soleil) par jour, moyenne des jours, en chaque maille."""
    nx, ny, nz = normales(dem, cell)
    total = np.zeros(dem.shape, dtype=np.float32)
    duree = np.zeros(dem.shape, dtype=np.float32)
    for j in jours:
        debut = datetime.fromisoformat(j).replace(tzinfo=timezone.utc)
        for m in range(0, 1440, pas_min):
            az, alt = soleil(debut + timedelta(minutes=m + pas_min / 2), lat, lon)
            if alt <= 0:
                continue
            a, h = math.radians(az), math.radians(alt)
            sx, sy, sz = math.sin(a) * math.cos(h), math.cos(a) * math.cos(h), math.sin(h)
            cos_inc = nx * sx + ny * sy + nz * sz
            masse = 1 / (math.sin(h) + 0.50572 * (alt + 6.07995) ** -1.6364)
            poids = pas_min * TAU ** (masse - 1)
            eclaire = (cos_inc > 0) & ~ombre_portee(dem, cell, az, alt)
            total += np.where(eclaire, cos_inc * poids, 0)
            duree += eclaire * np.float32(pas_min)
    return total / len(jours), duree / len(jours)


# --- Tuiles ----------------------------------------------------------------------------------------------------------

def tuile_x(lon: float, z: int) -> int:
    return int((lon + 180) / 360 * 2 ** z)


def tuile_y(lat: float, z: int) -> int:
    return int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * 2 ** z)


def tuile_lat(y: float, z: int) -> float:
    return math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * y / 2 ** z))))


def tuile_lon(x: float, z: int) -> float:
    return x / 2 ** z * 360 - 180


def url_relief(z: int, x: int, y: int) -> str:
    size = 2 * E / 2 ** z
    b = f"{-E + x * size:.2f},{E - (y + 1) * size:.2f},{-E + (x + 1) * size:.2f},{E - y * size:.2f}"
    return ("https://data.geopf.fr/wms-r?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap"
            "&LAYERS=ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES&STYLES=&FORMAT=image%2Fx-bil%3Bbits%3D32"
            f"&CRS=EPSG:3857&BBOX={b}&WIDTH={TILE}&HEIGHT={TILE}")


def relief_ign(z: int, x: int, y: int) -> np.ndarray | None:
    """Une tuile de relief IGN (gardée sur le disque) ; None si elle ne vient pas."""
    f = RELIEF / str(z) / str(x) / f"{y}.bil"
    if not f.exists():
        for essai in range(4):
            try:
                with urllib.request.urlopen(url_relief(z, x, y), timeout=60) as r:
                    data = r.read()
                if len(data) != TILE * TILE * 4:
                    return None
                f.parent.mkdir(parents=True, exist_ok=True)
                f.write_bytes(data)
                break
            except Exception:  # réseau : on réessaie un peu plus tard
                time.sleep(2 + 5 * essai)
        else:
            return None
    v = np.frombuffer(f.read_bytes(), dtype="<f4").reshape(TILE, TILE).copy()
    v[~(v > -1000) | (v > 9000)] = 0
    return v


def taille_maille(z: int, y_centre: float) -> float:
    return 2 * E / 2 ** z / TILE * math.cos(math.radians(tuile_lat(y_centre, z)))


def calculer_bloc(z: int, bx: int, by: int, relief=relief_ign) -> int:
    """Un bloc de BLOC × BLOC tuiles (relief pris avec MARGE autour). Rend le nombre de tuiles écrites."""
    n = BLOC + 2 * MARGE
    dem = np.zeros((n * TILE, n * TILE), dtype=np.float32)
    manque = 0
    for j in range(n):
        for i in range(n):
            v = relief(z, bx - MARGE + i, by - MARGE + j)
            if v is None:
                manque += 1
            else:
                dem[j * TILE:(j + 1) * TILE, i * TILE:(i + 1) * TILE] = v
    if not dem.any():
        return 0
    cy = by + BLOC / 2
    lat, lon = tuile_lat(cy, z), tuile_lon(bx + BLOC / 2, z)
    cell = taille_maille(z, cy)
    # Seulement l'intérieur du bloc est gardé (la marge ne sert qu'aux ombres venues de loin).
    dedans = (slice(MARGE * TILE, (MARGE + BLOC) * TILE),) * 2
    jours = [tuple(v[dedans] for v in energie(dem, cell, lat, lon, [j])) for j in NIVEAUX]
    plein = dem[dedans] != 0
    ecrites = 0
    for mois in range(1, 13):
        pm = poids_mois(mois)
        for k, mesure in enumerate(MESURES):
            v = sum(w * jours[i][k] for i, w in pm)
            img = np.where(plein, 1 + np.clip(np.round(v / UNITE_MIN), 0, 253), 0).astype(np.uint8)
            for j in range(BLOC):
                for i in range(BLOC):
                    t = img[j * TILE:(j + 1) * TILE, i * TILE:(i + 1) * TILE]
                    if t.any():
                        ecrire(z, bx + i, by + j, t, dossier(mesure, mois))
                        ecrites += mesure == MESURES[0] and mois == 1
    return int(ecrites)


def dossier(mesure: str, mois: int) -> Path:
    return TUILES / mesure / f"{mois:02d}"


def ecrire(z: int, x: int, y: int, img: np.ndarray, ou: Path) -> None:
    f = ou / str(z) / str(x) / f"{y}.png"
    f.parent.mkdir(parents=True, exist_ok=True)
    tmp = f.with_suffix(".tmp")
    Image.fromarray(np.ascontiguousarray(img), "L").save(tmp, "PNG", optimize=True)
    os.replace(tmp, f)


def lire(z: int, x: int, y: int, ou: Path) -> np.ndarray | None:
    f = ou / str(z) / str(x) / f"{y}.png"
    return np.asarray(Image.open(f).convert("L")) if f.exists() else None


def pyramide(bbox: tuple[float, float, float, float], ou: Path, z_haut: int = ZOOM) -> int:
    """Zooms z_haut − 1 à ZOOM_MIN : moyenne de 4 mailles filles (les vides ne comptent pas)."""
    n = 0
    for z in range(z_haut - 1, ZOOM_MIN - 1, -1):
        for x in range(tuile_x(bbox[0], z), tuile_x(bbox[2], z) + 1):
            for y in range(tuile_y(bbox[3], z), tuile_y(bbox[1], z) + 1):
                somme = np.zeros((TILE, TILE), dtype=np.float32)
                nb = np.zeros((TILE, TILE), dtype=np.float32)
                for dj in (0, 1):
                    for di in (0, 1):
                        f = lire(z + 1, 2 * x + di, 2 * y + dj, ou)
                        if f is None:
                            continue
                        r = f.astype(np.float32).reshape(TILE // 2, 2, TILE // 2, 2)
                        a = r > 0
                        part = (slice(dj * 128, (dj + 1) * 128), slice(di * 128, (di + 1) * 128))
                        somme[part] = (r * a).sum(axis=(1, 3))
                        nb[part] = a.sum(axis=(1, 3))
                if not nb.any():
                    continue
                ecrire(z, x, y, np.where(nb > 0, np.round(somme / np.maximum(nb, 1)), 0).astype(np.uint8), ou)
                n += 1
    return n


def zone(bbox: tuple[float, float, float, float], z: int = ZOOM) -> None:
    x0, x1 = tuile_x(bbox[0], z), tuile_x(bbox[2], z)
    y0, y1 = tuile_y(bbox[3], z), tuile_y(bbox[1], z)
    blocs = [(bx, by) for by in range(y0 - y0 % BLOC, y1 + 1, BLOC) for bx in range(x0 - x0 % BLOC, x1 + 1, BLOC)]
    print(f"{len(blocs)} blocs de {BLOC} × {BLOC} tuiles (zoom {z})", flush=True)
    t0 = time.time()
    for k, (bx, by) in enumerate(blocs, 1):
        # Reprise : un bloc dont la dernière tuile existe est déjà fait.
        if (dossier(MESURES[-1], 12) / str(z) / str(bx + BLOC - 1) / f"{by + BLOC - 1}.png").exists():
            continue
        n = calculer_bloc(z, bx, by)
        reste = (time.time() - t0) / k * (len(blocs) - k)
        print(f"bloc {k}/{len(blocs)} : {n} tuiles, encore ≈ {reste / 3600:.1f} h", flush=True)
    n = sum(pyramide(bbox, dossier(m, mois), z) for m in MESURES for mois in range(1, 13))
    print(f"Zooms {ZOOM_MIN} à {z - 1} : {n} tuiles", flush=True)


def main(args: list[str]) -> int:
    p = argparse.ArgumentParser(description="Calcule les tuiles de la carte Soleil.")
    p.add_argument("zones", nargs="*", help=", ".join(ZONES))
    p.add_argument("--bbox", help="ouest,sud,est,nord")
    p.add_argument("--zones", dest="liste", action="store_true", help="liste des zones")
    p.add_argument("--menage", action="store_true", help="efface le relief téléchargé à la fin")
    a = p.parse_args(args)
    if a.liste or (not a.zones and not a.bbox):
        for k, v in ZONES.items():
            print(f"{k:12} {v}")
        return 0
    bboxes = [ZONES[z] for z in a.zones] + ([tuple(float(v) for v in a.bbox.split(","))] if a.bbox else [])
    for b in bboxes:
        zone(b)
    if a.menage:
        import shutil
        shutil.rmtree(RELIEF, ignore_errors=True)
    print(f"Fini : tuiles dans {TUILES}", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
