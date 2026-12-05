"""Photo de ma voiture (Seb, 5/12, maquette « Photo de ma voiture ») : le serveur floute la plaque puis détoure la
voiture, et renvoie un PNG transparent recadré. Tout se fait ici, la photo ne part nulle part ailleurs.

Deux petits modèles ONNX, téléchargés une fois dans /data/modeles (volume du conteneur) :
- plaques : YOLOv9 « license-plate end2end » d'open-image-models (7 Mo, licence MIT), ~30 ms ;
- détourage : IS-Net « general use » de rembg (170 Mo, Apache 2.0), 1 à 2 s sur le processeur du VPS.
Seulement numpy, Pillow et onnxruntime : pas d'OpenCV ni de rembg (trop lourds pour le conteneur).
"""
from __future__ import annotations

import io
import os
import threading
import urllib.request
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter, ImageOps

DOSSIER = Path(os.environ.get("MODELES_DIR", "/data/modeles"))
MODELES = {
    "plaques": ("plaques.onnx", "https://github.com/ankandrew/open-image-models/releases/download/assets/yolo-v9-t-384-license-plates-end2end.onnx"),
    "detourage": ("isnet-general-use.onnx", "https://github.com/danielgatis/rembg/releases/download/v0.0.0/isnet-general-use.onnx"),
}
COTE_MAX = 1600  # la photo est réduite avant tout calcul
LARGEUR_SORTIE = 720
_sessions: dict[str, object] = {}
_verrou = threading.Lock()


class PasDeVoiture(ValueError):
    """Rien de net au milieu de la photo."""


def _session(nom: str):
    import onnxruntime as ort  # chargé à la première photo seulement
    with _verrou:
        if nom not in _sessions:
            fichier, url = MODELES[nom]
            chemin = DOSSIER / fichier
            if not chemin.exists():
                DOSSIER.mkdir(parents=True, exist_ok=True)
                tmp = chemin.with_suffix(".part")
                urllib.request.urlretrieve(url, tmp)
                tmp.rename(chemin)
            o = ort.SessionOptions()
            o.intra_op_num_threads = 2  # le VPS sert aussi le reste
            _sessions[nom] = ort.InferenceSession(str(chemin), o, providers=["CPUExecutionProvider"])
        return _sessions[nom]


def plaques(img: Image.Image, seuil: float = 0.4) -> list[tuple[int, int, int, int]]:
    """Cadres (x1, y1, x2, y2) des plaques trouvées, en pixels de img."""
    cote = 384
    r = min(cote / img.width, cote / img.height)
    w, h = round(img.width * r), round(img.height * r)
    fond = Image.new("RGB", (cote, cote), (114, 114, 114))
    dx, dy = (cote - w) / 2, (cote - h) / 2
    fond.paste(img.resize((w, h), Image.BILINEAR), (round(dx - 0.1), round(dy - 0.1)))
    x = (np.asarray(fond, dtype=np.float32) / 255.0).transpose(2, 0, 1)[None]
    s = _session("plaques")
    sortie = s.run(None, {s.get_inputs()[0].name: x})[0]
    cadres = []
    for _, x1, y1, x2, y2, _, score in sortie:
        if score >= seuil:
            cadres.append((int((x1 - dx) / r), int((y1 - dy) / r), int((x2 - dx) / r) + 1, int((y2 - dy) / r) + 1))
    return cadres


def flouter(img: Image.Image, cadres: list[tuple[int, int, int, int]]) -> Image.Image:
    """Floute fort chaque cadre, un peu élargi."""
    img = img.copy()
    for x1, y1, x2, y2 in cadres:
        mx, my = (x2 - x1) // 4 + 2, (y2 - y1) // 3 + 2
        b = (max(0, x1 - mx), max(0, y1 - my), min(img.width, x2 + mx), min(img.height, y2 + my))
        morceau = img.crop(b)
        img.paste(morceau.filter(ImageFilter.GaussianBlur(max(6, (b[3] - b[1]) // 2))), b[:2])
    return img


def masque(img: Image.Image) -> np.ndarray:
    """Probabilité « premier plan » (0..1) pour chaque pixel de img (même prétraitement que rembg pour IS-Net)."""
    cote = 1024
    x = np.asarray(img.convert("RGB").resize((cote, cote), Image.LANCZOS), dtype=np.float32)
    x = x / max(float(x.max()), 1e-6) - 0.5
    s = _session("detourage")
    m = s.run(None, {s.get_inputs()[0].name: x.transpose(2, 0, 1)[None]})[0][0, 0]
    m = (m - m.min()) / max(float(m.max() - m.min()), 1e-6)
    return np.asarray(Image.fromarray((m * 255).astype(np.uint8)).resize(img.size, Image.LANCZOS), dtype=np.float32) / 255.0


def garder_le_morceau_central(m: np.ndarray, seuil: float = 0.5) -> np.ndarray:
    """Ne garde que la tache la plus grande qui touche le tiers central (les voitures voisines partent)."""
    petit = np.asarray(Image.fromarray((m * 255).astype(np.uint8)).resize((160, 160 * m.shape[0] // m.shape[1] or 1)), dtype=np.uint8) > seuil * 255
    h, w = petit.shape
    etiquettes = np.zeros((h, w), dtype=np.int32)
    tailles: dict[int, int] = {}
    n = 0
    for y0 in range(h):
        for x0 in range(w):
            if petit[y0, x0] and not etiquettes[y0, x0]:
                n += 1
                etiquettes[y0, x0] = n
                file, taille = deque([(y0, x0)]), 0
                while file:
                    y, x = file.popleft()
                    taille += 1
                    for yy, xx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                        if 0 <= yy < h and 0 <= xx < w and petit[yy, xx] and not etiquettes[yy, xx]:
                            etiquettes[yy, xx] = n
                            file.append((yy, xx))
                tailles[n] = taille
    centre = etiquettes[h // 3: 2 * h // 3, w // 3: 2 * w // 3]
    candidats = {int(e) for e in np.unique(centre) if e}
    if not candidats or tailles[max(candidats, key=tailles.__getitem__)] < 0.03 * h * w:
        raise PasDeVoiture("pas de voiture au milieu de la photo")
    garde = max(candidats, key=tailles.__getitem__)
    zone = Image.fromarray(((etiquettes == garde) * 255).astype(np.uint8)).resize((m.shape[1], m.shape[0]), Image.BILINEAR)
    zone = zone.filter(ImageFilter.MaxFilter(9))  # un peu de marge pour ne pas rogner le bord de la voiture
    return m * (np.asarray(zone, dtype=np.float32) / 255.0)


def detourer(octets: bytes) -> bytes:
    """Photo (JPEG ou PNG) → PNG transparent de la voiture seule, plaque floutée, recadré."""
    img = ImageOps.exif_transpose(Image.open(io.BytesIO(octets))).convert("RGB")
    img.thumbnail((COTE_MAX, COTE_MAX))
    img = flouter(img, plaques(img))
    m = garder_le_morceau_central(masque(img))
    alpha = Image.fromarray((np.clip(m, 0, 1) * 255).astype(np.uint8))
    sortie = img.convert("RGBA")
    sortie.putalpha(alpha)
    boite = alpha.point(lambda v: 255 if v > 24 else 0).getbbox()
    if boite:
        sortie = sortie.crop(boite)
    if sortie.width > LARGEUR_SORTIE:
        sortie = sortie.resize((LARGEUR_SORTIE, round(sortie.height * LARGEUR_SORTIE / sortie.width)), Image.LANCZOS)
    tampon = io.BytesIO()
    sortie.save(tampon, "PNG", optimize=True)
    return tampon.getvalue()


if __name__ == "__main__":
    # Lancé à part par le serveur pour chaque photo : la mémoire du détourage (~1 Go pendant 2 s) est rendue juste après.
    import sys
    try:
        sys.stdout.buffer.write(detourer(sys.stdin.buffer.read()))
    except PasDeVoiture:
        sys.exit(2)
