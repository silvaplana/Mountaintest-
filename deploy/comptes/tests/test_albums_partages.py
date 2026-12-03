"""🔗 Partager l'album d'une sortie (Seb, 3/12, §7.38) : lien public, page, message « album », arrêt."""
import uuid

from test_buddies import JPEG, bande_avec_julie, nouvelle_photo, nouvelle_sortie, photos, sync  # noqa: F401
from test_serveur import client, entete  # noqa: F401


def test_lien_page_message_arret(client, photos):  # noqa: F811
    gid, julie = bande_avec_julie(client)
    so = nouvelle_sortie(gid, participants=[julie])
    ph = nouvelle_photo(so["sortie"])
    assert sync(client, ops=[so, ph])["refus"] == []
    for t in ("petite", "grande"):
        assert client.put(f"/buddies/photos/{ph['photo']}/{t}", content=JPEG, headers=entete(sub="seb")).status_code == 200
    # Hors de la sortie : pas de lien.
    assert client.post(f"/buddies/sorties/{so['sortie']}/lien-album", headers=entete(sub="luc")).status_code == 409
    r = client.post(f"/buddies/sorties/{so['sortie']}/lien-album", headers=entete(sub="seb")).json()
    code = r["code"]
    assert r["lien"].endswith(f"/api/a/{code}")
    # Le même lien la deuxième fois.
    assert client.post(f"/buddies/sorties/{so['sortie']}/lien-album", headers=entete(sub="seb")).json()["code"] == code
    # Sans compte : les infos, la page, les photos.
    i = client.get(f"/a/{code}/infos").json()
    assert i["photos"] == [ph["photo"]] and i["par"] == "seb"
    page = client.get(f"/a/{code}")
    assert page.status_code == 200 and f'src="{code}/photos/{ph["photo"]}/petite"' in page.text and "og:image" in page.text
    assert client.get(f"/a/{code}/photos/{ph['photo']}/grande").content == JPEG
    assert client.get(f"/a/{code}/photos/{uuid.uuid4()}/grande").status_code == 404
    assert client.get(f"/a/{code}/photos/{ph['photo']}/video").status_code == 404
    # Un message « album » dans le groupe ; un code inconnu est refusé.
    m = {"id": "m1", "type": "message", "message": str(uuid.uuid4()), "groupe": gid, "nature": "album", "texte": code}
    assert sync(client, ops=[m])["refus"] == []
    assert sync(client, ops=[{**m, "id": "m2", "message": str(uuid.uuid4()), "texte": "inconnu"}])["refus"]
    # Julie (de la sortie) arrête les liens : plus rien ne s'ouvre.
    assert client.delete(f"/buddies/sorties/{so['sortie']}/lien-album", headers=entete(sub="julie")).json() == {"arretes": 1}
    assert client.get(f"/a/{code}/infos").status_code == 404
    assert client.get(f"/a/{code}").status_code == 404
    assert client.get(f"/a/{code}/photos/{ph['photo']}/grande").status_code == 404
    # Un nouveau partage donne un nouveau lien.
    assert client.post(f"/buddies/sorties/{so['sortie']}/lien-album", headers=entete(sub="seb")).json()["code"] != code


def test_message_sortie(client, photos):  # noqa: F811
    """🗓 Une sortie en carte dans la messagerie (Seb, 3/12) : une sortie que je vois ; son nom vient du serveur."""
    import json
    gid, julie = bande_avec_julie(client)
    so = nouvelle_sortie(gid, participants=[julie])
    assert sync(client, ops=[so])["refus"] == []
    m = {"id": "s1", "type": "message", "message": str(uuid.uuid4()), "groupe": gid, "nature": "sortie",
         "texte": json.dumps({"s": so["sortie"], "n": "faux nom", "d": "24-25/01/2026", "l": "https://x/i?c=1"})}
    r = sync(client, ops=[m])
    assert r["refus"] == []
    recu = [x for x in r["messages"] if x["id"] == m["message"]][0]
    t = json.loads(recu["texte"])
    assert t["s"] == so["sortie"] and t["n"] != "faux nom" and t["d"] == "24-25/01/2026"
    assert sync(client, ops=[{**m, "id": "s2", "message": str(uuid.uuid4()), "texte": json.dumps({"s": str(uuid.uuid4())})}])["refus"]
    assert sync(client, ops=[{**m, "id": "s3", "message": str(uuid.uuid4()), "texte": "pas du json"}])["refus"]


def test_message_une_photo(client, photos):  # noqa: F811
    """📷 Une seule photo de l'album en carte : « code/photo » ; une photo hors de l'album est refusée."""
    gid, julie = bande_avec_julie(client)
    so = nouvelle_sortie(gid, participants=[julie])
    ph = nouvelle_photo(so["sortie"])
    assert sync(client, ops=[so, ph])["refus"] == []
    for t in ("petite", "grande"):
        client.put(f"/buddies/photos/{ph['photo']}/{t}", content=JPEG, headers=entete(sub="seb"))
    code = client.post(f"/buddies/sorties/{so['sortie']}/lien-album", headers=entete(sub="seb")).json()["code"]
    m = {"id": "p1", "type": "message", "message": str(uuid.uuid4()), "groupe": gid, "nature": "album", "texte": f"{code}/{ph['photo']}"}
    assert sync(client, ops=[m])["refus"] == []
    assert sync(client, ops=[{**m, "id": "p2", "message": str(uuid.uuid4()), "texte": f"{code}/{uuid.uuid4()}"}])["refus"]
    page = client.get(f"/a/{code}").text
    assert "location.hash" in page
