"""Carte « Soleil » (Seb, 5/12) : calcul des tuiles mois par mois (soleil.py) et leur service."""
from datetime import datetime, timezone

import numpy as np

import serveur
import soleil
from test_serveur import client  # noqa: F401  (fixture partagée)


def test_position_du_soleil_comme_le_telephone():
    # Mêmes valeurs que capacitor/tests/shade.test.ts : solstice à La Ciotat, midi solaire.
    az, alt = soleil.soleil(datetime(2026, 6, 21, 11, 39, tzinfo=timezone.utc), 43.17, 5.6)
    assert 70 < alt < 70.6 and abs(az - 180) < 2


def test_mois_entre_deux_journees_calculees():
    assert [round(soleil.declinaison(j)) for j in (soleil.NIVEAUX[0], soleil.NIVEAUX[-1])] == [-23, 23]
    for mois in range(1, 13):
        p = soleil.poids_mois(mois)
        assert abs(sum(w for _, w in p) - 1) < 1e-9
    assert soleil.poids_mois(12)[0][0] == 0 and soleil.poids_mois(6)[-1][0] == 6


def test_ombre_d_un_mur():
    # Plaine avec un mur de 100 m, soleil à l'ouest à 45° : ombre de 100 m (10 mailles de 10 m) à l'est du mur.
    dem = np.zeros((20, 60), dtype=np.float32)
    dem[:, 10] = 100
    o = soleil.ombre_portee(dem, 10.0, 270, 45)
    assert o[5, 11:20].all() and not o[5, 22:].any() and not o[5, :10].any()
    # Même mur couché (est-ouest), soleil au sud : ombre au nord (lignes au-dessus).
    o = soleil.ombre_portee(dem.T.copy(), 10.0, 180, 45)
    assert o[1:10, 5].all() and not o[12:, 5].any()


def test_energie_et_duree():
    plat = np.full((64, 64), 1000, dtype=np.float32)
    e, d = soleil.energie(plat, 10.0, 45.0, 6.3, ["2027-01-15"])
    # Plaine en janvier : ~9 h de soleil, mais bas : moins de 3 h de plein soleil.
    assert 60 < e[32, 32] < 180
    assert 8.5 * 60 < d[32, 32] < 9.7 * 60
    y = np.arange(64, dtype=np.float32)[:, None]
    face_sud = np.repeat(1000 + (63 - y) * 10.0, 64, axis=1).astype(np.float32)  # monte vers le nord
    face_nord = np.repeat(1000 + y * 10.0, 64, axis=1).astype(np.float32)        # monte vers le sud
    assert soleil.energie(face_nord, 10.0, 45.0, 6.3, ["2027-01-15"])[0][32, 32] < 10
    assert soleil.energie(face_sud, 10.0, 45.0, 6.3, ["2027-01-15"])[0][32, 32] > e[32, 32]


def test_bloc_puis_pyramide(tmp_path, monkeypatch):
    monkeypatch.setattr(soleil, "TUILES", tmp_path)
    monkeypatch.setattr(soleil, "BLOC", 2)
    monkeypatch.setattr(soleil, "MARGE", 1)
    monkeypatch.setattr(soleil, "NIVEAUX", ["2026-12-21", "2027-06-21"])
    plat = np.full((256, 256), 1500, dtype=np.float32)
    assert soleil.calculer_bloc(12, 2128, 1468, lambda z, x, y: plat) == 4
    dec = soleil.lire(12, 2129, 1469, soleil.dossier("duree", 12)).astype(float)
    jui = soleil.lire(12, 2129, 1469, soleil.dossier("duree", 7)).astype(float)
    assert dec.min() > 0 and 8 < (dec.mean() - 1) * 15 / 60 < 10  # ~8 h 40 de soleil le 15/12 (au quart d'heure)
    assert jui.mean() > 1.6 * dec.mean()
    e = soleil.lire(12, 2129, 1469, soleil.dossier("energie", 7)).astype(float)
    assert e.mean() < jui.mean()  # le plein soleil vaut moins que les heures
    lon, lat = soleil.tuile_lon(2129, 12), soleil.tuile_lat(1469, 12)
    assert soleil.pyramide((lon, lat, lon + 0.01, lat + 0.01), soleil.dossier("duree", 12), 12) >= 2
    assert soleil.lire(11, 1064, 734, soleil.dossier("duree", 12)) is not None


def test_tuile_servie(client, tmp_path, monkeypatch):
    monkeypatch.setattr(serveur, "DOSSIER_SOLEIL", str(tmp_path))
    monkeypatch.setattr(soleil, "TUILES", tmp_path)
    assert client.get("/soleil/energie/1/14/1/2.png").status_code == 204
    assert client.get("/soleil/autre/1/14/1/2.png").status_code == 404
    assert client.get("/soleil/duree/13/14/1/2.png").status_code == 404
    soleil.ecrire(14, 1, 2, np.ones((256, 256), dtype=np.uint8), soleil.dossier("duree", 3))
    r = client.get("/soleil/duree/3/14/1/2.png")
    assert r.status_code == 200 and r.headers["content-type"] == "image/png"
