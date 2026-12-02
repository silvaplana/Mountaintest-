"""🗺 « Montrer ma carte » hors appel par REST + SSE (Seb, 29/11) : cartes_montrees.py et les routes /cartes/{mid}/…"""
import pytest

import cartes_montrees
import serveur
from evenements import Evenements
from test_buddies import bande_avec_julie, sync
from test_serveur import client, entete  # noqa: F401  (fixture partagée)


@pytest.fixture()
def recus(monkeypatch):
    """Ce qui part dans les flux SSE, par compte."""
    cartes_montrees._vider()
    l: list = []
    f = Evenements()
    # Les « synchronise-toi » de la messagerie ne comptent pas ici : seulement la carte et les repères.
    monkeypatch.setattr(f, "publier", lambda qui, ev: l.append((str(qui), ev)) if ev.get("type") in ("carte", "doigt") else None)
    monkeypatch.setattr(serveur, "flux", f)
    return l


def carte(client, gid, texte="sse"):
    r = sync(client, ops=[{"id": "c1", "type": "message", "message": "11111111-1111-4111-8111-111111111111",
                           "groupe": gid, "nature": "carte", "texte": texte}])
    assert r["refus"] == [], r
    return "11111111-1111-4111-8111-111111111111"


def vue(z, s=1000, n=1):
    return {"carte": {"c": [6.0, 45.0], "z": z, "b": 0, "p": 0, "fond": "auto"}, "s": s, "n": n}


def test_montrer_suivre_rattraper_finir(client, recus):
    gid, julie = bande_avec_julie(client)
    mid = carte(client, gid)
    seb = sync(client)["moi"]
    # Le mode vient du message : « sse », sans LiveKit.
    r = client.post(f"/cartes/{mid}", headers=entete(sub="julie"))
    assert r.status_code == 200, r.text
    assert r.json()["mode"] == "sse" and r.json()["moi"]["id"] == julie
    # Julie arrive avant tout morceau : rien à lire, mais elle est inscrite.
    assert client.get(f"/cartes/{mid}/etat", headers=entete(sub="julie")).json()["messages"] == []
    assert client.post(f"/cartes/{mid}/etat", headers=entete(sub="seb"), json=vue(12)).json() == {"ok": True}
    assert [(q, e["type"], e["m"]["carte"]["z"]) for q, e in recus] == [(julie, "carte", 12)]
    assert recus[0][1]["de"]["id"] == seb
    # Un morceau plus vieux arrivé en retard est jeté, sans rien pousser.
    recus.clear()
    assert client.post(f"/cartes/{mid}/etat", headers=entete(sub="seb"), json=vue(10, n=0)).json() == {"ok": False}
    assert recus == []
    client.post(f"/cartes/{mid}/etat", headers=entete(sub="seb"), json={"traces": [], "s": 1000, "n": 2})
    # L'écran d'activité ouvert (Seb, 2/12) : une nature comme les autres.
    assert client.post(f"/cartes/{mid}/etat", headers=entete(sub="seb"), json={"ecran": {"e": "sorties", "defil": 0.5}, "s": 1000, "n": 3}).json() == {"ok": True}
    # Reconnexion du flux de Julie : elle relit tout, le dernier état de chaque nature.
    lu = client.get(f"/cartes/{mid}/etat", headers=entete(sub="julie")).json()
    assert lu["par"]["id"] == seb and sorted(next(iter(k for k in m if k not in "sn")) for m in lu["messages"]) == ["carte", "ecran", "traces"]
    # Ce n'est pas la carte de Julie : elle ne peut pas envoyer d'état.
    assert client.post(f"/cartes/{mid}/etat", headers=entete(sub="julie"), json=vue(3, n=9)).status_code == 403
    # Fin : poussée à Julie, l'état est oublié.
    recus.clear()
    client.post(f"/cartes/{mid}/etat", headers=entete(sub="seb"), json={"carteFin": True, "s": 1000, "n": 4})
    assert [e["m"] for _, e in recus] == [{"carteFin": True, "s": 1000, "n": 4}]
    assert client.get(f"/cartes/{mid}/etat", headers=entete(sub="julie")).json()["messages"] == []


def test_doigts_dans_les_deux_sens(client, recus):
    gid, julie = bande_avec_julie(client)
    mid = carte(client, gid)
    seb = sync(client)["moi"]
    client.get(f"/cartes/{mid}/etat", headers=entete(sub="julie"))
    client.post(f"/cartes/{mid}/doigt", headers=entete(sub="julie"), json={"doigt": [6.1, 45.1], "dn": 5})
    assert [(q, e["type"], e["de"]["id"]) for q, e in recus] == [(seb, "doigt", julie)]
    client.post(f"/cartes/{mid}/doigt", headers=entete(sub="julie"), json={"doigt": [6.2, 45.2], "dn": 4})  # vieux
    assert len(recus) == 1
    assert client.get(f"/cartes/{mid}/etat", headers=entete(sub="julie")).json()["doigts"][0]["doigt"] == [6.1, 45.1]


def test_hors_conversation_refuse(client, recus):
    gid, _ = bande_avec_julie(client)
    mid = carte(client, gid)
    assert client.get(f"/cartes/{mid}/etat", headers=entete(sub="luc")).status_code == 409


def test_livekit_garde_son_chemin(client, recus, monkeypatch):
    import appels
    monkeypatch.setattr(appels, "LIVEKIT_URL", "wss://x")
    monkeypatch.setattr(appels, "LIVEKIT_CLE", "cle")
    monkeypatch.setattr(appels, "LIVEKIT_SECRET", "secret-de-test-assez-long-pour-hs256")
    gid, _ = bande_avec_julie(client)
    mid = carte(client, gid, texte="")
    r = client.post(f"/cartes/{mid}", headers=entete(sub="julie")).json()
    assert r["mode"] == "livekit" and r["jeton"]
