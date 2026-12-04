"""⭐ Étoiles et avis des itinéraires (Seb, 4/12) : moyenne de tout Mountain Buddies, buddies nommés, avis écrits."""
from test_buddies import bande_avec_julie  # noqa: F401
from test_serveur import client, entete  # noqa: F401


def noter(client, qui, cle, note, avis=""):  # noqa: F811
    return client.put(f"/notes/{cle}", json={"note": note, "avis": avis}, headers=entete(sub=qui))


def lire(client, qui, cles):  # noqa: F811
    return client.post("/notes", json={"cles": cles}, headers=entete(sub=qui))


def test_moyenne_buddies_et_avis(client):  # noqa: F811
    bande_avec_julie(client)
    assert noter(client, "seb", "osm:123", 4).status_code == 200
    assert noter(client, "julie", "osm:123", 5, "Superbe lac, partir tôt").status_code == 200
    assert noter(client, "luc", "osm:123", 2, "Trop de monde").status_code == 200  # pas dans le groupe
    # Ma note change, sans compter deux fois.
    assert noter(client, "seb", "osm:123", 3, "Bien").status_code == 200
    liste = lire(client, "seb", ["osm:123", "c2c:9"]).json()
    assert set(liste) == {"osm:123"}
    o = liste["osm:123"]
    assert o["nombre"] == 3 and o["moyenne"] == 3.3 and o["mienne"] == 3 and o["mon_avis"] == "Bien"
    assert [b["note"] for b in o["buddies"]] == [5]  # Julie nommée, pas Luc
    assert "avis" not in o  # les avis : dans la fiche seulement
    fiche = lire(client, "seb", ["osm:123"]).json()["osm:123"]
    assert sorted((a["texte"], a["buddy"]) for a in fiche["avis"]) == [("Superbe lac, partir tôt", True), ("Trop de monde", False)]


def test_refus(client):  # noqa: F811
    assert noter(client, "seb", "osm:1", 6).status_code == 409
    assert noter(client, "seb", "osm:1", True).status_code == 409
    assert noter(client, "seb", "inconnu:1", 3).status_code == 409
    assert noter(client, "seb", "osm:1", 3, "x" * 1001).status_code == 409
    assert lire(client, "seb", [f"osm:{i}" for i in range(301)]).status_code == 409
    assert client.put("/notes/osm:1", json={"note": 3}).status_code in (401, 403)
