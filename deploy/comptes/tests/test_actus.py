"""📰 Actus du Super User (Seb, 30/11) : le texte d'accueil et des actus de temps à autre."""
from datetime import date, timedelta

from test_roles import rendre_super_user
from test_serveur import client, entete  # noqa: F401  (fixture partagée)


def test_publier_lire_sans_connexion_et_retirer(client):
    client.get("/moi", headers=entete())
    rendre_super_user("u1")
    assert client.get("/actus").json() == {"accueil": None, "actus": []}
    demain = (date.today() + timedelta(days=1)).isoformat()
    a = client.post("/super/actus", json={"texte": "Sortie raquettes samedi", "jusqu_au": demain}, headers=entete()).json()
    client.post("/super/actus", json={"texte": "Bienvenue v1", "accueil": True}, headers=entete())
    b = client.post("/super/actus", json={"texte": "Bienvenue v2", "accueil": True}, headers=entete()).json()
    r = client.get("/actus").json()
    assert r["accueil"]["texte"] == "Bienvenue v2" and [x["texte"] for x in r["actus"]] == ["Sortie raquettes samedi"]
    assert r["actus"][0]["jusqu_au"] == demain
    assert len(client.get("/super/actus", headers=entete()).json()) == 3
    client.delete(f"/super/actus/{b['id']}", headers=entete())
    client.delete(f"/super/actus/{a['id']}", headers=entete())
    r = client.get("/actus").json()
    assert r["accueil"]["texte"] == "Bienvenue v1" and r["actus"] == []


def test_actu_terminee_plus_montree_et_date_obligatoire(client):
    client.get("/moi", headers=entete())
    rendre_super_user("u1")
    hier = (date.today() - timedelta(days=1)).isoformat()
    assert client.post("/super/actus", json={"texte": "x", "jusqu_au": hier}, headers=entete()).status_code == 422
    assert client.post("/super/actus", json={"texte": "x"}, headers=entete()).status_code == 422
    assert client.post("/super/actus", json={"texte": "x", "jusqu_au": date.today().isoformat()}, headers=entete()).status_code == 200
    assert len(client.get("/actus").json()["actus"]) == 1


def test_reserve_au_super_user(client):
    assert client.post("/super/actus", json={"texte": "x", "accueil": True}, headers=entete()).status_code == 403
    assert client.get("/super/actus", headers=entete()).status_code == 403
