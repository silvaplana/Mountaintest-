"""Buddies bloc 1 : Groupes, Me Time, invitations, synchro (même faux Logto que test_serveur)."""
import uuid

import pytest

from test_serveur import client, entete  # noqa: F401  (fixture partagée)


def sync(client, sub="seb", ops=(), depuis=None):
    r = client.post("/buddies/sync", headers=entete(sub=sub), json={"ops": list(ops), "depuis": depuis})
    assert r.status_code == 200, r.text
    return r.json()


def nouveau_groupe(nom="Ski du dimanche"):
    return {"id": str(uuid.uuid4()), "type": "creer_groupe", "groupe": str(uuid.uuid4()), "nom": nom}


def invitation(gid, code="CodeSecret0123456789", canal="sms", nom="Julie"):
    return {"id": str(uuid.uuid4()), "type": "inviter", "groupe": gid, "invitation": str(uuid.uuid4()),
            "code": code, "canal": canal, "nom": nom, "contact": "06 12 34 56 78"}


def par_nom(r, nom):
    return next(g for g in r["groupes"] if g["nom"] == nom)


def ancien_me_time(sub, avec_sortie):
    """Un Me Time d'avant le 25 novembre, posé directement en base (le serveur n'en crée plus)."""
    import buddies
    import serveur
    from modeles import Groupe, Membre, Sortie, Utilisateur
    with serveur.Sessions() as s:
        u = s.scalar(buddies.select(Utilisateur).where(Utilisateur.logto_id == sub))
        gid = uuid.uuid5(buddies.ESPACE_ME_TIME, str(u.id))
        s.add(Groupe(id=gid, nom="Me Time", nature="me_time", cree_par=u.id, cree_le=buddies.FIN_ME_TIME - buddies.timedelta(days=1)))
        s.flush()
        s.add(Membre(groupe_id=gid, utilisateur_id=u.id, role="admin"))
        if avec_sortie:
            s.add(Sortie(id=uuid.uuid4(), groupe_id=gid, nom="Sainte-Victoire", debut="2026-11-29", fin="2026-11-29", cree_par=u.id))
        s.commit()
        return str(gid)


def test_plus_de_me_time(client):
    """Seb, 25 novembre : le Me Time disparaît, effacé avec ses sorties (choix « Tout effacer »)."""
    assert sync(client)["groupes"] == []
    vide = ancien_me_time("seb", avec_sortie=False)
    assert vide not in sync(client)["ids"]
    sync(client, sub="julie")
    ancien_me_time("julie", avec_sortie=True)
    r = sync(client, sub="julie")
    assert r["ids"] == [] and r["ids_sorties"] == []


def test_creer_un_groupe_hors_ligne_puis_renvoyer(client):
    op = nouveau_groupe()
    r = sync(client, ops=[op])
    g = par_nom(r, "Ski du dimanche")
    assert g["id"] == op["groupe"] and g["nature"] == "bande"
    # Réponse perdue : le téléphone renvoie la même opération, rien n'est créé deux fois.
    r = sync(client, ops=[op])
    assert len(r["ids"]) == 1 and r["refus"] == []


def test_inviter_puis_rejoindre_par_le_lien(client):
    op = nouveau_groupe()
    gid = op["groupe"]
    r = sync(client, ops=[op, invitation(gid)])
    assert par_nom(r, "Ski du dimanche")["invitations"][0]["nom"] == "Julie"
    # Aperçu pour la page du lien, sans connexion.
    a = client.get("/invitations/CodeSecret0123456789").json()
    assert a["groupe"] == "Ski du dimanche" and a["par"] == "seb"
    assert client.get("/invitations/inconnu").status_code == 404
    # Julie installe l'appli, se connecte et rejoint.
    r = sync(client, sub="julie", ops=[{"id": "x", "type": "rejoindre", "code": "CodeSecret0123456789"}])
    g = par_nom(r, "Ski du dimanche")
    assert [m["role"] for m in g["membres"]] == ["admin_principal", "membre"]
    assert g["invitations"] == []  # l'invitation de Julie est utilisée
    # Seb la voit arriver dans « nouveautés depuis ».
    assert len(par_nom(sync(client), "Ski du dimanche")["membres"]) == 2


def test_qr_code_sert_a_plusieurs(client):
    op = nouveau_groupe()
    sync(client, ops=[op, invitation(op["groupe"], canal="qr", nom="")])
    for qui in ("julie", "luc"):
        sync(client, sub=qui, ops=[{"id": qui, "type": "rejoindre", "code": "CodeSecret0123456789"}])
    g = par_nom(sync(client), "Ski du dimanche")
    assert len(g["membres"]) == 3 and len(g["invitations"]) == 1


def test_nouveautes_depuis(client):
    r = sync(client, ops=[nouveau_groupe()])
    curseur = r["curseur"]
    # Rien de neuf : liste vide, mais les ids disent toujours quels groupes garder.
    r2 = sync(client, depuis=curseur)
    assert len(r2["ids"]) == 1
    # Après la marge de 5 s le même curseur ne renverrait plus rien ; ici on vérifie seulement le format.
    assert all("membres" in g for g in r2["groupes"])


def test_droits_et_depart(client):
    op = nouveau_groupe()
    gid = op["groupe"]
    sync(client, ops=[op, invitation(gid)])
    julie = sync(client, sub="julie", ops=[{"id": "j", "type": "rejoindre", "code": "CodeSecret0123456789"}])["moi"]
    # Un simple membre ne retire personne : refusé, la file du téléphone n'est pas bloquée.
    seb = par_nom(sync(client), "Ski du dimanche")["membres"][0]["id"]
    r = sync(client, sub="julie", ops=[{"id": "r1", "type": "retirer", "groupe": gid, "buddy": seb}])
    assert r["refus"][0]["id"] == "r1"
    # Seb (admin principal, le créateur) la nomme admin puis quitte : Julie devient admin principale.
    sync(client, ops=[{"id": "a", "type": "nommer_admin", "groupe": gid, "buddy": julie},
                      {"id": "q", "type": "quitter", "groupe": gid}])
    assert gid not in sync(client)["ids"]
    g = par_nom(sync(client, sub="julie"), "Ski du dimanche")
    assert [(m["id"], m["role"]) for m in g["membres"]] == [(julie, "admin_principal")]
    # Dernier membre parti : le groupe disparaît.
    sync(client, sub="julie", ops=[{"id": "q2", "type": "quitter", "groupe": gid}])
    assert gid not in sync(client, sub="julie")["ids"]


def test_dernier_admin_qui_part_passe_la_main(client):
    op = nouveau_groupe()
    gid = op["groupe"]
    sync(client, ops=[op, invitation(gid)])
    sync(client, sub="julie", ops=[{"id": "j", "type": "rejoindre", "code": "CodeSecret0123456789"}])
    sync(client, ops=[{"id": "q", "type": "quitter", "groupe": gid}])
    assert par_nom(sync(client, sub="julie"), "Ski du dimanche")["membres"][0]["role"] == "admin_principal"


@pytest.mark.parametrize("op", [
    {"type": "inconnue"},
    {"type": "creer_groupe", "groupe": str(uuid.uuid4()), "nom": "   "},
    {"type": "creer_groupe", "groupe": "pas-un-uuid", "nom": "x"},
    {"type": "creer_groupe", "groupe": str(uuid.uuid4()), "nom": "x", "photo": "javascript:x"},
    {"type": "rejoindre", "code": "inconnu"},
    {"type": "quitter", "groupe": "pas-un-uuid"},
])
def test_operations_refusees(client, op):
    r = sync(client, ops=[{"id": "o", **op}])
    assert r["refus"][0]["id"] == "o"




def test_groupe_d_un_autre_invisible(client):
    op = nouveau_groupe()
    sync(client, ops=[op])
    r = sync(client, sub="luc", ops=[invitation(op["groupe"], code="AutreCode0123456789")])
    assert r["refus"] and op["groupe"] not in r["ids"]


def test_le_pseudo_change_arrive_chez_les_buddies(client):
    op = nouveau_groupe()
    sync(client, ops=[op, invitation(op["groupe"])])
    sync(client, sub="julie", ops=[{"id": "j", "type": "rejoindre", "code": "CodeSecret0123456789"}])
    client.put("/moi", headers=entete(sub="julie"), json={"pseudo": "Julie M."})
    g = par_nom(sync(client), "Ski du dimanche")
    assert g["membres"][1]["pseudo"] == "Julie M."


def test_les_initiales_viennent_du_prenom_et_du_nom(client):
    """Planning (Seb, 27/11) : « SR » pour Sébastien Richard, pas « S » tiré du pseudo « Sebri ». Le nom ne part pas."""
    op = nouveau_groupe()
    sync(client, ops=[op, invitation(op["groupe"])])
    sync(client, sub="julie", ops=[{"id": "j", "type": "rejoindre", "code": "CodeSecret0123456789"}])
    r = client.put("/moi", headers=entete(sub="seb"), json={"pseudo": "Sebri", "prenom": "sébastien", "nom": "Richard"})
    assert r.status_code == 200, r.text
    m = par_nom(sync(client, sub="julie"), "Ski du dimanche")["membres"]
    assert [x["initiales"] for x in m] == ["SR", ""] and "nom" not in m[0]
    # Ma photo prime ; retirée, elle reste retirée (la photo Google ne revient pas).
    assert client.put("/moi", headers=entete(sub="seb"), json={"photo": "data:image/jpeg;base64,AA"}).json()["photo"].startswith("data:")
    assert client.put("/moi", headers=entete(sub="seb"), json={"photo": ""}).json()["photo"] == ""


def test_le_super_user_voit_les_vrais_noms(client):
    """Seb, 5/12 : dans la messagerie, le Super User voit « Prénom Nom (surnom) » de chacun ; les autres, rien de plus."""
    from test_roles import rendre_super_user
    op = nouveau_groupe()
    sync(client, ops=[op, invitation(op["groupe"], canal="qr")])
    for qui in ("julie", "luc"):
        sync(client, sub=qui, ops=[{"id": qui, "type": "rejoindre", "code": "CodeSecret0123456789"}])
    client.put("/moi", headers=entete(sub="julie"), json={"pseudo": "jujul", "prenom": "Julie", "nom": "Martin"})
    rendre_super_user("seb")
    r = sync(client)
    julie = sync(client, sub="julie")
    assert r["vrais_noms"] == {julie["moi"]: "Julie Martin (jujul)"}  # Luc n'a donné ni prénom ni nom ; pas moi
    assert "vrais_noms" not in julie and "vrais_noms" not in sync(client, sub="luc")


def test_colonnes_ajoutees_a_une_base_existante(monkeypatch):
    """Base créée par la version précédente (sans nature, photo, canal…) : les colonnes s'ajoutent au démarrage."""
    import serveur
    from sqlalchemy import create_engine, inspect, text
    moteur = create_engine("sqlite+pysqlite:///:memory:")
    with moteur.begin() as c:
        c.execute(text("CREATE TABLE utilisateurs (id CHAR(32) PRIMARY KEY)"))
        c.execute(text("CREATE TABLE groupes (id CHAR(32) PRIMARY KEY, nom VARCHAR(80))"))
        c.execute(text("CREATE TABLE invitations (id CHAR(32) PRIMARY KEY, code VARCHAR(32))"))
    monkeypatch.setattr(serveur, "moteur", moteur)
    serveur.ajouter_colonnes()
    serveur.ajouter_colonnes()  # relançable
    with moteur.connect() as c:
        assert {"nature", "photo"} <= {x["name"] for x in inspect(c).get_columns("groupes")}
        assert {"canal", "nom", "contact", "acceptee_par"} <= {x["name"] for x in inspect(c).get_columns("invitations")}


# ------------------------------------------------------------------ bloc 2 : Sorties et traces partagées

def nouvelle_sortie(gid, participants=(), nom="Week-end Queyras", debut="2026-12-12", fin="2026-12-13"):
    return {"id": str(uuid.uuid4()), "type": "creer_sortie", "sortie": str(uuid.uuid4()), "groupe": gid, "nom": nom,
            "debut": debut, "fin": fin, "lieu": "Ceillac", "participants": list(participants)}


def bande_avec_julie(client):
    op = nouveau_groupe()
    gid = op["groupe"]
    sync(client, ops=[op, invitation(gid)])
    julie = sync(client, sub="julie", ops=[{"id": "j", "type": "rejoindre", "code": "CodeSecret0123456789"}])["moi"]
    return gid, julie


def test_buddy_time_dans_un_groupe(client):
    gid, julie = bande_avec_julie(client)
    op = nouvelle_sortie(gid, participants=[julie, str(uuid.uuid4())])  # un inconnu est ignoré
    r = sync(client, ops=[op, op])  # renvoyé deux fois : une seule sortie
    assert r["refus"] == [] and r["ids_sorties"] == [op["sortie"]]
    so = r["sorties"][0]
    assert so["groupe"] == gid and so["debut"] == "2026-12-12" and so["lieu"] == "Ceillac"
    assert sorted(p["id"] for p in so["participants"]) == sorted([r["moi"], julie])
    # Julie le voit, Luc (hors du groupe) non.
    assert sync(client, sub="julie")["ids_sorties"] == [op["sortie"]]
    assert sync(client, sub="luc")["ids_sorties"] == []


def test_ancien_telephone_range_dans_me_time(client):
    """Un téléphone pas encore à jour range une sortie dans « me-time » : refusé, il dit de choisir un groupe."""
    r = sync(client, ops=[nouvelle_sortie("me-time")])
    assert "groupe" in r["refus"][0]["raison"] and r["ids_sorties"] == []


def test_inviter_un_copain_a_une_seule_sortie(client):
    g = nouveau_groupe()
    op = nouvelle_sortie(g["groupe"])
    inv = {**invitation(None, code="SortieCode0123456789"), "groupe": None, "sortie": op["sortie"]}
    r = sync(client, ops=[g, op, inv])
    assert r["refus"] == [] and r["sorties"][0]["invitations"][0]["nom"] == "Julie"
    assert client.get("/invitations/SortieCode0123456789").json()["sortie"] is True
    # Paul rejoint la sortie, sans entrer dans le groupe de Seb.
    rp = sync(client, sub="paul", ops=[{"id": "p", "type": "rejoindre", "code": "SortieCode0123456789"}])
    assert rp["ids_sorties"] == [op["sortie"]]
    assert rp["ids"] == []
    assert len(sync(client)["sorties"][0]["participants"]) == 2


def test_partager_une_trace_dans_un_buddy_time_et_un_groupe(client):
    gid, julie = bande_avec_julie(client)
    so = nouvelle_sortie(gid, participants=[julie])
    ligne = [[6.7, 44.65], [6.71, 44.66], [6.72, 44.67]]
    t1 = {"id": "t1", "type": "partager_trace", "trace": str(uuid.uuid4()), "sortie": so["sortie"], "nom": "Col Girardin",
          "ligne": ligne, "mot": "On fait ça samedi ?"}
    t2 = {"id": "t2", "type": "partager_trace", "trace": str(uuid.uuid4()), "groupe": gid, "nom": "Tour du lac", "ligne": ligne}
    r = sync(client, ops=[so, t1, t2, t1])
    assert r["refus"] == [] and len(r["ids_traces"]) == 2
    r = sync(client, sub="julie")
    t = next(x for x in r["traces"] if x["nom"] == "Col Girardin")
    assert t["sortie"] == so["sortie"] and t["ligne"][0] == [6.7, 44.65] and t["mot"] == "On fait ça samedi ?"
    assert t["par"]["pseudo"] == "seb"
    assert sync(client, sub="luc")["ids_traces"] == []


@pytest.mark.parametrize("mauvais", [
    {"debut": "12/12/2026"},
    {"debut": "2026-12-13", "fin": "2026-12-12"},
    {"nom": "  "},
])
def test_buddy_time_refuse(client, mauvais):
    g = nouveau_groupe()
    op = {**nouvelle_sortie(g["groupe"]), **mauvais}
    assert sync(client, ops=[g, op])["refus"]


def test_trace_refusee(client):
    g = nouveau_groupe()
    op = {"id": "t", "type": "partager_trace", "trace": str(uuid.uuid4()), "groupe": g["groupe"], "nom": "x", "ligne": [[1, 2]]}
    assert sync(client, ops=[g, op])["refus"]
    # Sortie d'un autre : invisible
    g = nouveau_groupe()
    so = nouvelle_sortie(g["groupe"])
    sync(client, ops=[g, so])
    op = {**op, "ligne": [[1, 2], [3, 4]], "groupe": None, "sortie": so["sortie"]}
    assert sync(client, sub="luc", ops=[op])["refus"]


def test_trace_pas_en_double(client):
    """Seb, 3/12 : « aiguille lauze » associée deux fois à la même sortie apparaissait deux fois."""
    gid, julie = bande_avec_julie(client)
    so = nouvelle_sortie(gid, participants=[julie])
    ligne = [[6.7, 44.65], [6.71, 44.66], [6.72, 44.67]]
    t = lambda **k: {"id": str(uuid.uuid4()), "type": "partager_trace", "trace": str(uuid.uuid4()), "sortie": so["sortie"],  # noqa: E731
                     "nom": "aiguille lauze", "ligne": ligne, **k}
    r = sync(client, ops=[so, t(), t(), t(nom="Autre nom"), t(ligne=[*ligne, [6.720001, 44.670001]]),
                          t(nom="Le Roux", ligne=[[6.7, 44.65], [6.8, 44.7]]), t(groupe=gid, sortie=None)])
    assert r["refus"] == [] and len(r["ids_traces"]) == 3  # la trace, « Le Roux », et la même dans le groupe
    # Julie peut partager la même trace : ce n'est pas la sienne.
    assert len(sync(client, sub="julie", ops=[t()])["ids_traces"]) == 4


def test_partager_une_trace_a_une_personne(client):
    """Seb, 5/12 : une trace se partage aussi à une seule personne, dans notre discussion à deux."""
    gid, julie = bande_avec_julie(client)
    r = sync(client, ops=[{"id": "d", "type": "duo", "buddy": julie}])
    duo = next(g["id"] for g in r["groupes"] if g["nature"] == "duo")
    t = {"id": "t", "type": "partager_trace", "trace": str(uuid.uuid4()), "groupe": duo, "nom": "Tour du lac",
         "ligne": [[6.7, 44.65], [6.71, 44.66]]}
    assert sync(client, ops=[t])["refus"] == []
    rj = sync(client, sub="julie")
    assert [(x["groupe"], x["nom"]) for x in rj["traces"]] == [(duo, "Tour du lac")]
    assert sync(client, sub="luc")["ids_traces"] == []


def test_dedoublonner_traces(client, capsys):
    import dedoublonner_traces
    import serveur
    from modeles import TracePartagee, Utilisateur
    from sqlalchemy import select
    gid, julie = bande_avec_julie(client)
    so = nouvelle_sortie(gid, participants=[julie])
    sync(client, ops=[so])
    ligne = '[[6.7,44.65],[6.71,44.66]]'
    with serveur.Sessions() as s:
        seb = s.scalar(select(Utilisateur).where(Utilisateur.logto_id == "seb"))
        sid = uuid.UUID(so["sortie"])
        for i, (nom, l) in enumerate([("aiguille lauze", ligne), ("Le Roux", '[[6.7,44.65],[6.8,44.7]]'),
                                      ("aiguille lauze", ligne), ("Aiguille Lauze ", '[[6.7,44.65],[6.71,44.66001]]')]):
            s.add(TracePartagee(id=uuid.uuid4(), sortie_id=sid, nom=nom, ligne=l, par=seb.id,
                                cree_le=serveur.buddies.maintenant() + serveur.buddies.timedelta(seconds=i)))
        s.commit()
    assert dedoublonner_traces.main([]) == 0
    assert "2 trace(s) en double" in capsys.readouterr().out
    assert len(sync(client)["ids_traces"]) == 4  # rien d'enlevé sans --supprimer
    dedoublonner_traces.main(["--supprimer"])
    r = sync(client)
    assert sorted(x["nom"] for x in r["traces"]) == ["Le Roux", "aiguille lauze"]
    assert dedoublonner_traces.main([]) == 0 and "0 trace(s)" in capsys.readouterr().out.splitlines()[-1]


# ------------------------------------------------------------------ bloc 3 : planning de saison

def nouveau_planning(gid, dates=(("2026-12-05", "2026-12-06"), ("2026-12-12", "2026-12-13"))):
    return {"id": str(uuid.uuid4()), "type": "creer_planning", "planning": str(uuid.uuid4()), "groupe": gid,
            "nom": "Saison ski 2026-27", "dates": [list(d) for d in dates], "limite": "2026-11-30"}


def dispo(pid, debut, etat, mot=""):
    return {"id": str(uuid.uuid4()), "type": "dispo", "planning": pid, "debut": debut, "etat": etat, "mot": mot}


def test_planning_de_saison(client):
    gid, julie = bande_avec_julie(client)
    op = nouveau_planning(gid)
    pid = op["planning"]
    r = sync(client, ops=[op, op, dispo(pid, "2026-12-05", "oui")])
    assert r["refus"] == [] and r["ids_plannings"] == [pid]
    p = r["plannings"][0]
    assert p["dates"] == [["2026-12-05", "2026-12-06"], ["2026-12-12", "2026-12-13"]] and p["limite"] == "2026-11-30"
    assert p["par"]["pseudo"] == "seb"
    # Julie le reçoit et répond ; elle change d'avis, puis efface.
    r = sync(client, sub="julie", ops=[dispo(pid, "2026-12-05", "peut", "Samedi seulement"), dispo(pid, "2026-12-12", "non"),
                                       dispo(pid, "2026-12-12", "oui"), dispo(pid, "2026-12-12", "")])
    assert r["refus"] == []
    d = {(x["qui"], x["debut"]): (x["etat"], x["mot"]) for x in r["plannings"][0]["dispos"]}
    assert d == {(r["moi"], "2026-12-05"): ("peut", "Samedi seulement"), (sync(client)["moi"], "2026-12-05"): ("oui", "")}
    # Seb reçoit le planning changé ; Luc, hors de la bande, ne le voit pas et ne peut pas répondre.
    assert sync(client, depuis=r["curseur"])["plannings"][0]["id"] == pid
    assert sync(client, sub="luc", ops=[dispo(pid, "2026-12-05", "oui")])["ids_plannings"] == []
    assert sync(client, sub="luc", ops=[dispo(pid, "2026-12-05", "oui")])["refus"]


@pytest.mark.parametrize("mauvais", [
    {"dates": []},
    {"dates": [["2026-12-06", "2026-12-05"]]},
    {"limite": "30/11"},
    {"nom": " "},
])
def test_planning_refuse(client, mauvais):
    gid, _ = bande_avec_julie(client)
    assert sync(client, ops=[{**nouveau_planning(gid), **mauvais}])["refus"]


def test_dispo_refusee(client):
    gid, _ = bande_avec_julie(client)
    op = nouveau_planning(gid)
    sync(client, ops=[op])
    assert sync(client, ops=[dispo(op["planning"], "2026-12-19", "oui")])["refus"]  # date hors planning
    assert sync(client, ops=[dispo(op["planning"], "2026-12-05", "bof")])["refus"]


# ------------------------------------------------------------------ bloc 4 : album

JPEG = b"\xff\xd8\xff\xe0" + b"x" * 100


def nouvelle_photo(sid, prise_le="2026-12-12T09:30:00", lon=6.7, lat=44.6):
    return {"id": str(uuid.uuid4()), "type": "ajouter_photo", "photo": str(uuid.uuid4()), "sortie": sid,
            "prise_le": prise_le, "lon": lon, "lat": lat}


@pytest.fixture()
def photos(tmp_path, monkeypatch):
    import buddies
    monkeypatch.setattr(buddies, "DOSSIER_PHOTOS", str(tmp_path / "photos"))
    monkeypatch.setattr(buddies, "DOSSIER_FICHIERS", str(tmp_path / "fichiers"))
    return tmp_path / "photos"


def test_album_deposer_voir_etoile_retirer(client, photos):
    gid, julie = bande_avec_julie(client)
    so = nouvelle_sortie(gid, participants=[julie])
    ph = nouvelle_photo(so["sortie"])
    r = sync(client, ops=[so, ph, ph])
    assert r["refus"] == [] and r["ids_photos"] == [ph["photo"]]
    p = r["photos"][0]
    assert p["par"]["pseudo"] == "seb" and p["lon"] == 6.7 and p["envoyee"] is False and p["etoile"] is False
    url = f"/buddies/photos/{ph['photo']}"
    # Le fichier : Julie ne peut pas l'envoyer à la place de Seb ; Seb l'envoie, Julie le lit.
    assert client.put(url + "/grande", content=JPEG, headers=entete(sub="julie")).status_code == 403
    assert client.get(url + "/petite", headers=entete(sub="julie")).status_code == 404  # pas encore arrivée
    assert client.put(url + "/petite", content=b"pas un jpeg", headers=entete(sub="seb")).status_code == 422
    assert client.put(url + "/petite", content=JPEG, headers=entete(sub="seb")).status_code == 200
    assert client.put(url + "/grande", content=JPEG, headers=entete(sub="seb")).status_code == 200
    lu = client.get(url + "/grande", headers=entete(sub="julie"))
    assert lu.status_code == 200 and lu.content == JPEG
    assert client.get(url + "/grande", headers=entete(sub="luc")).status_code == 404  # hors de la sortie
    # Julie met une ⭐ ; elle ne peut pas retirer la photo de Seb.
    r = sync(client, sub="julie", ops=[{"id": "e", "type": "etoile", "photo": ph["photo"], "etoile": True},
                                       {"id": "x", "type": "retirer_photo", "photo": ph["photo"]}])
    assert len(r["refus"]) == 1 and r["photos"][0]["etoile"] is True and r["photos"][0]["envoyee"] is True
    # 📍 Julie replace la photo sur la carte ; une position impossible est refusée.
    r = sync(client, sub="julie", ops=[{"id": "p1", "type": "placer_photo", "photo": ph["photo"], "lon": 6.36, "lat": 45.04},
                                       {"id": "p2", "type": "placer_photo", "photo": ph["photo"], "lon": 600, "lat": 45}])
    assert len(r["refus"]) == 1 and r["photos"][0]["lon"] == 6.36 and r["photos"][0]["lat"] == 45.04
    # Seb la retire : fichiers effacés, plus dans l'album.
    r = sync(client, ops=[{"id": "y", "type": "retirer_photo", "photo": ph["photo"]}])
    assert r["ids_photos"] == [] and list(photos.iterdir()) == []


def test_album_photo_placee_par_l_heure(client, photos):
    """🕓 Photo posée d'après son heure sur la trace de son auteur : marquée ; replacée à la main, elle ne l'est plus."""
    gid, julie = bande_avec_julie(client)
    so = nouvelle_sortie(gid, participants=[julie])
    ph = {**nouvelle_photo(so["sortie"]), "par_heure": True}
    sans = {**nouvelle_photo(so["sortie"], lon=None, lat=None), "par_heure": True}  # sans lieu : rien d'estimé
    r = sync(client, ops=[so, ph, sans])
    assert sorted(p["par_heure"] for p in r["photos"]) == [False, True]
    r = sync(client, ops=[{"id": "p1", "type": "placer_photo", "photo": ph["photo"], "lon": 6.36, "lat": 45.04}])
    assert [p["par_heure"] for p in r["photos"] if p["id"] == ph["photo"]] == [False]
    r = sync(client, ops=[{"id": "p2", "type": "placer_photo", "photo": sans["photo"], "lon": 6.4, "lat": 45, "par_heure": True}])
    assert [p["par_heure"] for p in r["photos"] if p["id"] == sans["photo"]] == [True]


def test_album_photo_de_course(client, photos):
    """Photos triées le soir : rattachées à la course (trace partagée dans la sortie) où elles ont été prises (Seb, 4/12)."""
    gid, julie = bande_avec_julie(client)
    so = nouvelle_sortie(gid, participants=[julie])
    tr = str(uuid.uuid4())
    trace = {"id": "t1", "type": "partager_trace", "trace": tr, "sortie": so["sortie"], "nom": "Col du Lautaret",
             "ligne": [[6.4, 45.03], [6.41, 45.04]], "mot": ""}
    ph = {**nouvelle_photo(so["sortie"]), "trace": tr}
    sans = nouvelle_photo(so["sortie"])
    r = sync(client, ops=[so, trace, ph, sans])
    assert sorted(str(p["trace"]) for p in r["photos"]) == sorted([tr, "None"])


MP4 = b"\x00\x00\x00\x18ftypmp42" + b"v" * 100


def test_album_film_du_survol(client, photos):
    """🎥 Film d'un survol 3D rangé dans l'album : couverture JPEG (petite, grande) + le film ; arrivé quand le film l'est."""
    gid, julie = bande_avec_julie(client)
    so = nouvelle_sortie(gid, participants=[julie])
    film = {**nouvelle_photo(so["sortie"]), "video": True}
    r = sync(client, ops=[so, film])
    assert r["refus"] == [] and r["photos"][0]["video"] is True
    url = f"/buddies/photos/{film['photo']}"
    assert client.put(url + "/video", content=JPEG, headers=entete(sub="seb")).status_code == 422  # pas un film
    for t in ("petite", "grande"):
        assert client.put(url + f"/{t}", content=JPEG, headers=entete(sub="seb")).status_code == 200
    assert sync(client, sub="julie")["photos"][0]["envoyee"] is False  # la couverture seule ne suffit pas
    assert client.put(url + "/video", content=MP4, headers=entete(sub="seb")).status_code == 200
    lu = client.get(url + "/video", headers=entete(sub="julie"))
    assert lu.status_code == 200 and lu.content == MP4 and lu.headers["content-type"] == "video/mp4"
    assert sync(client, sub="julie")["photos"][0]["envoyee"] is True
    # Une photo ordinaire n'accepte pas de film.
    ph = nouvelle_photo(so["sortie"])
    sync(client, ops=[ph])
    assert client.put(f"/buddies/photos/{ph['photo']}/video", content=MP4, headers=entete(sub="seb")).status_code == 422
    # Retirer le film efface aussi la vidéo.
    sync(client, ops=[{"id": "z", "type": "retirer_photo", "photo": film["photo"]}])
    assert not any(f.name.startswith(film["photo"]) for f in photos.iterdir())


def test_photo_refusee(client, photos):
    g = nouveau_groupe()
    so = nouvelle_sortie(g["groupe"])
    sync(client, ops=[g, so])
    assert sync(client, ops=[nouvelle_photo(so["sortie"], prise_le="hier")])["refus"]
    assert sync(client, sub="luc", ops=[nouvelle_photo(so["sortie"])])["refus"]  # Sortie d'un autre
    # Sans position (photo sans GPS) : acceptée.
    assert sync(client, ops=[nouvelle_photo(so["sortie"], lon=None, lat=None)])["photos"][0]["lon"] is None


# ------------------------------------------------------------------ bloc 5 : carnet

def op(type_=None, **k):
    return {"id": str(uuid.uuid4()), **({"type": type_} if type_ else {}), **k}


def test_carnet_recits_fiches_conditions(client):
    gid, julie = bande_avec_julie(client)
    so = nouvelle_sortie(gid, participants=[julie])
    sid = so["sortie"]
    r = sync(client, ops=[so, op("recit", sortie=sid, texte="  Départ à la frontale de Castello.  "),
                          op("fiche", sortie=sid, jour="2026-12-12", nom="Castello → refuge", depart="07:10", duree=320, distance=11000,
                             denivele=1240),
                          op("carnet", sortie=sid, difficulte="T3", meteo="☀️ 4°", conditions="Lac gelé sur les bords")])
    assert r["refus"] == []
    seb = r["moi"]
    c = r["sorties"][0]["carnet"]
    assert c["recits"][0]["texte"] == "Départ à la frontale de Castello." and c["recits"][0]["par"]["id"] == seb
    assert c["fiches"] == [{"jour": "2026-12-12", "nom": "Castello → refuge", "depart": "07:10", "duree": 320, "distance": 11000,
                            "denivele": 1240}]
    assert (c["difficulte"], c["meteo"], c["conditions"]) == ("T3", "☀️ 4°", "Lac gelé sur les bords")
    # Julie ajoute son texte, signé ; elle le voit dans la synchro suivante (la sortie a bougé).
    curseur = sync(client, sub="julie")["curseur"]
    r = sync(client, sub="julie", ops=[op("recit", sortie=sid, texte="Polenta et génépi.")], depuis=curseur)
    assert [x["par"]["id"] for x in r["sorties"][0]["carnet"]["recits"]] == [seb, julie]
    # Seb corrige le sien (le dernier envoyé gagne), puis efface la fiche (tout vide).
    r = sync(client, ops=[op("recit", sortie=sid, texte="Départ à 6 h."), op("fiche", sortie=sid, jour="2026-12-12")])
    c = r["sorties"][0]["carnet"]
    assert {x["par"]["id"]: x["texte"] for x in c["recits"]} == {seb: "Départ à 6 h.", julie: "Polenta et génépi."}
    assert c["fiches"] == []
    # Un texte vide efface le mien seulement.
    c = sync(client, ops=[op("recit", sortie=sid, texte="")])["sorties"][0]["carnet"]
    assert [x["par"]["id"] for x in c["recits"]] == [julie]


@pytest.mark.parametrize("mauvais", [
    {"type": "fiche", "jour": "2026-12-14", "nom": "après"},  # hors des dates
    {"type": "fiche", "jour": "2026-12-12", "depart": "7h10"},
    {"type": "fiche", "jour": "2026-12-12", "duree": -5},
    {"type": "fiche", "jour": "2026-12-12", "distance": "loin"},
])
def test_fiche_refusee(client, mauvais):
    g = nouveau_groupe()
    so = nouvelle_sortie(g["groupe"])
    sync(client, ops=[g, so])
    assert sync(client, ops=[op(sortie=so["sortie"], **mauvais)])["refus"]


def test_carnet_d_un_autre_refuse(client):
    g = nouveau_groupe()
    so = nouvelle_sortie(g["groupe"])
    sync(client, ops=[g, so])
    for o in (op("recit", sortie=so["sortie"], texte="intrus"), op("carnet", sortie=so["sortie"], meteo="pluie")):
        assert sync(client, sub="luc", ops=[o])["refus"]
    c = sync(client)["sorties"][0]["carnet"]
    assert c["recits"] == [] and c["meteo"] == ""


# ------------------------------------------------------------------ bloc 6 : Buddy count partagé

def nouvelle_depense(sid, paye_par, pour, montant=24000, titre="Gîte Les Baladins", jour="2026-12-12", did=None):
    return op("depense", depense=did or str(uuid.uuid4()), sortie=sid, titre=titre, montant=montant, paye_par=paye_par, pour=list(pour), jour=jour)


def test_buddy_count_partage_entre_telephones(client):
    gid, julie = bande_avec_julie(client)
    so = nouvelle_sortie(gid, participants=[julie])
    seb = sync(client, ops=[so])["moi"]
    gite = nouvelle_depense(so["sortie"], seb, [seb, julie])
    r = sync(client, ops=[gite, gite])  # renvoyée : une seule dépense
    assert r["refus"] == [] and r["ids_depenses"] == [gite["depense"]]
    assert r["depenses"][0]["montant"] == 24000 and sorted(r["depenses"][0]["pour"]) == sorted([seb, julie])
    # Julie la voit, la corrige (dernière version gagne) et ajoute l'essence qu'elle a payée.
    essence = nouvelle_depense(so["sortie"], julie, [seb, julie], montant=12500, titre="Essence + péage")
    r = sync(client, sub="julie", ops=[{**gite, "id": "c", "montant": 25000}, essence])
    assert r["refus"] == []
    assert {d["titre"]: d["montant"] for d in r["depenses"]} == {"Gîte Les Baladins": 25000, "Essence + péage": 12500}
    # Seb retire l'essence ; Luc (hors de la sortie) ne voit rien et ne peut rien ajouter.
    r = sync(client, ops=[op("retirer_depense", depense=essence["depense"])])
    assert r["ids_depenses"] == [gite["depense"]]
    assert sync(client, sub="luc")["ids_depenses"] == []
    assert sync(client, sub="luc", ops=[nouvelle_depense(so["sortie"], seb, [seb])])["refus"]


def test_depense_refusee(client):
    gid, julie = bande_avec_julie(client)
    so = nouvelle_sortie(gid)  # Julie ne part pas
    seb = sync(client, ops=[so])["moi"]
    for mauvaise in (nouvelle_depense(so["sortie"], seb, [seb, julie]), nouvelle_depense(so["sortie"], julie, [seb]),
                     nouvelle_depense(so["sortie"], seb, []), nouvelle_depense(so["sortie"], seb, [seb], montant=0),
                     nouvelle_depense(so["sortie"], seb, [seb], jour="demain")):
        assert sync(client, ops=[mauvaise])["refus"], mauvaise


T0 = 1_795_000_000_000  # un matin pendant la sortie (ms) ; dans le passé : le serveur ramène à maintenant une heure future


def test_position_des_buddies_avec_l_epingle(client):
    gid, julie = bande_avec_julie(client)
    so = nouvelle_sortie(gid, participants=[julie])
    seb = sync(client, ops=[so])["moi"]
    sid = so["sortie"]
    # Sans épingle : la position est ignorée, personne n'apparaît.
    r = sync(client, ops=[op("position", sortie=sid, lat=44.6, lon=6.7, alt=2310.4, prise_le=T0)])
    assert r["refus"] == [] and r["positions"] == []
    # Seb enfonce l'épingle jusqu'à ce soir : sa position (gardée hors ligne, renvoyée deux fois) arrive chez Julie.
    pos = op("position", sortie=sid, lat=44.61, lon=6.71, alt=2310.4, prise_le=T0 + 60_000)
    r = sync(client, ops=[op("epingle", sortie=sid, enfoncee=True, quand=T0, jusqu=T0 + 10 * 3600_000), pos, pos,
                          op("position", sortie=sid, lat=1, lon=1, prise_le=T0 + 30_000)])  # plus ancienne : ignorée
    assert r["refus"] == []
    p, = sync(client, sub="julie")["positions"]
    assert (p["qui"], p["lat"], p["lon"], p["alt"], p["prise_le"]) == (seb, 44.61, 6.71, 2310, T0 + 60_000)
    # Seb relève l'épingle : la dernière position reste (grisée chez les autres), les suivantes sont ignorées.
    sync(client, ops=[op("epingle", sortie=sid, enfoncee=False, quand=T0 + 120_000),
                      op("position", sortie=sid, lat=44.7, lon=6.8, prise_le=T0 + 3600_000)])
    p, = sync(client, sub="julie")["positions"]
    assert p["jusqu"] == T0 + 120_000 and p["lat"] == 44.61
    # Luc, hors de la sortie, ne voit rien et ne peut pas s'épingler.
    assert sync(client, sub="luc")["positions"] == []
    assert sync(client, sub="luc", ops=[op("epingle", sortie=sid, enfoncee=True, quand=T0, jusqu=T0 + 1000)])["refus"]


def test_position_en_voiture(client):
    """Seb, 5/12 : le téléphone dit qu'il roule ; les autres reçoivent sa voiture (dessin du profil) avec la position."""
    gid, julie = bande_avec_julie(client)
    client.put("/moi", json={"voiture_modele": "Dacia Duster", "voiture_forme": "suv", "voiture_couleur": "bleu"}, headers=entete(sub="seb"))
    r = sync(client, ops=[op("epingle", groupe=gid, enfoncee=True, quand=T0, jusqu=T0 + 10 * 3600_000),
                          op("position", groupe=gid, lat=44.6, lon=6.7, prise_le=T0 + 60_000)])
    assert r["refus"] == []
    p, = sync(client, sub="julie")["positions"]
    assert "voiture" not in p
    sync(client, ops=[op("position", groupe=gid, lat=44.7, lon=6.8, prise_le=T0 + 360_000, en_voiture=True)])
    p, = sync(client, sub="julie")["positions"]
    assert p["voiture"] == {"modele": "Dacia Duster", "forme": "suv", "couleur": "bleu", "photo": None}
    # Il s'arrête : la position suivante, sans `en_voiture`, le remet en épingle.
    sync(client, ops=[op("position", groupe=gid, lat=44.7, lon=6.8, prise_le=T0 + 660_000)])
    p, = sync(client, sub="julie")["positions"]
    assert "voiture" not in p


def test_epingle_limitee_a_un_jour(client):
    gid, julie = bande_avec_julie(client)
    so = nouvelle_sortie(gid, participants=[julie])
    sync(client, ops=[so])
    r = sync(client, ops=[op("epingle", sortie=so["sortie"], enfoncee=True, quand=T0, jusqu=T0 + 5 * 24 * 3600_000)])
    assert r["positions"][0]["jusqu"] == T0 + 24 * 3600_000
    assert sync(client, ops=[op("epingle", sortie=so["sortie"], enfoncee=True, quand=T0, jusqu=T0 - 1)])["refus"]


def test_position_partagee_avec_un_buddy_group_hors_buddy_time(client):
    gid, julie = bande_avec_julie(client)
    seb = sync(client)["moi"]
    # 📍 de la colonne : Seb s'épingle dans le groupe, sans sortie ; Julie le voit.
    r = sync(client, ops=[op("epingle", groupe=gid, enfoncee=True, quand=T0, jusqu=T0 + 3600_000),
                          op("position", groupe=gid, lat=44.61, lon=6.71, alt=1500, prise_le=T0 + 60_000)])
    assert r["refus"] == []
    p, = sync(client, sub="julie")["positions"]
    assert (p["groupe"], p["qui"], p["lat"], p["prise_le"]) == (gid, seb, 44.61, T0 + 60_000) and "sortie" not in p
    # Relevée : la dernière reste, les suivantes sont ignorées.
    sync(client, ops=[op("epingle", groupe=gid, enfoncee=False, quand=T0 + 120_000),
                      op("position", groupe=gid, lat=45, lon=7, prise_le=T0 + 600_000)])
    p, = sync(client, sub="julie")["positions"]
    assert p["jusqu"] == T0 + 120_000 and p["lat"] == 44.61
    # Luc, hors du groupe, ne voit rien et ne peut pas s'y épingler.
    assert sync(client, sub="luc")["positions"] == []
    assert sync(client, sub="luc", ops=[op("epingle", groupe=gid, enfoncee=True, quand=T0, jusqu=T0 + 1000)])["refus"]


def nouvel_hebergement(sid, nom="Gîte Les Baladins", **k):
    champs = {"nature": "gîte", "prix_nuit": 59.6, "adresse": "Ceillac", "url": "https://exemple.fr/gite", "resume": "demi-pension",
              "lon": 6.78, "lat": 44.66, **k}
    return op("proposer_hebergement", hebergement=str(uuid.uuid4()), sortie=sid, nom=nom, **champs)


def test_hebergement_propose_coeurs_et_retenu(client):
    gid, julie = bande_avec_julie(client)
    so = nouvelle_sortie(gid, participants=[julie])
    seb = sync(client, ops=[so])["moi"]
    gite, refuge = nouvel_hebergement(so["sortie"]), nouvel_hebergement(so["sortie"], nom="Refuge de la Cime", lon=None, lat=None)
    r = sync(client, ops=[gite, gite, refuge, op("coeur", hebergement=gite["hebergement"], coeur=True)])
    assert r["refus"] == [] and r["ids_hebergements"] == [gite["hebergement"], refuge["hebergement"]]
    h = r["hebergements"][0]
    assert (h["nom"], h["prix_nuit"], h["coeurs"], h["retenu"], h["lon"]) == ("Gîte Les Baladins", 60, [seb], False, 6.78)
    # Julie met un ♥ au refuge et le retient ; puis elle retient le gîte : un seul retenu.
    r = sync(client, sub="julie", ops=[op("coeur", hebergement=refuge["hebergement"], coeur=True),
                                       op("retenir_hebergement", hebergement=refuge["hebergement"], retenu=True),
                                       op("retenir_hebergement", hebergement=gite["hebergement"], retenu=True)])
    assert r["refus"] == []
    assert {x["nom"]: (x["retenu"], len(x["coeurs"])) for x in r["hebergements"]} == {"Gîte Les Baladins": (True, 1), "Refuge de la Cime": (False, 1)}
    # Seb retire son ♥ et le refuge ; Luc (hors de la sortie) ne voit rien et ne peut rien faire.
    r = sync(client, ops=[op("coeur", hebergement=gite["hebergement"], coeur=False), op("retirer_hebergement", hebergement=refuge["hebergement"])])
    assert r["ids_hebergements"] == [gite["hebergement"]]
    assert sync(client, sub="luc")["ids_hebergements"] == []
    assert sync(client, sub="luc", ops=[op("coeur", hebergement=gite["hebergement"], coeur=True)])["refus"]
    assert sync(client, sub="luc", ops=[nouvel_hebergement(so["sortie"])])["refus"]


def test_hebergement_refuse(client):
    gid, julie = bande_avec_julie(client)
    so = nouvelle_sortie(gid, participants=[julie])
    sync(client, ops=[so])
    for mauvais in (nouvel_hebergement(so["sortie"], url="javascript:alert(1)"), nouvel_hebergement(so["sortie"], lat=None),
                    nouvel_hebergement(so["sortie"], prix_nuit=-5)):
        assert sync(client, ops=[mauvais])["refus"], mauvais


# ------------------------------------------------------------------ bloc 9 : messagerie

def nouveau_message(groupe=None, sortie=None, texte="On part à 7 h ?", **autres):
    op = {"id": str(uuid.uuid4()), "type": "message", "message": str(uuid.uuid4()), "nature": "texte", "texte": texte}
    op.update({"groupe": groupe} if groupe else {"sortie": sortie})
    op.update(autres)
    return op


def test_messages_dans_un_groupe_et_un_buddy_time(client, photos):
    gid, julie = bande_avec_julie(client)
    so = nouvelle_sortie(gid, participants=[julie])
    ph = nouvelle_photo(so["sortie"])
    m1 = nouveau_message(groupe=gid)
    m2 = nouveau_message(sortie=so["sortie"], nature="point", texte="", lon=6.71234567, lat=44.6)
    m3 = nouveau_message(sortie=so["sortie"], nature="photo", texte="", photo=ph["photo"])
    r = sync(client, ops=[so, ph, m1, m1, m2, m3])  # m1 renvoyé : un seul
    assert r["refus"] == [] and r["ids_messages"] == [m1["message"], m2["message"], m3["message"]]
    point = next(m for m in r["messages"] if m["nature"] == "point")
    assert point["sortie"] == so["sortie"] and point["lon"] == 6.712346 and point["par"] == r["moi"]
    # Julie les voit et répond ; Luc (hors du groupe) ne voit rien.
    rj = sync(client, sub="julie", ops=[nouveau_message(groupe=gid, texte="Ok pour moi")])
    assert len(rj["ids_messages"]) == 4 and rj["messages"][-1]["par"] == julie
    assert sync(client, sub="luc")["ids_messages"] == []
    # Julie ne supprime pas le message de l'admin ; lui, oui : la bulle reste, « Ce message a été supprimé ».
    assert sync(client, sub="julie", ops=[{"id": "x", "type": "retirer_message", "message": m1["message"]}])["refus"]
    r = sync(client, ops=[{"id": "y", "type": "retirer_message", "message": m1["message"]}])
    m = next(m for m in r["messages"] if m["id"] == m1["message"])
    assert m["supprime"] and m["texte"] == ""


def test_conversation_perso_avec_bud(client):
    """Ma conversation perso avec Bud (Seb, 4/12) : « seul » va dans mon Groupe perso, créé au premier message ;
    personne d'autre ne la voit."""
    q = nouveau_message(groupe="seul", texte="Bud, une rando vers Ceillac ?")
    rep = nouveau_message(groupe="seul", texte="J'en ai trois", bud=True)
    r = sync(client, ops=[q, rep])
    assert r["refus"] == []
    perso = next(g for g in r["groupes"] if g["nature"] == "me_time")
    assert [m["groupe"] for m in r["messages"]] == [perso["id"], perso["id"]] and r["messages"][1]["bud"]
    # Le suivant va dans le même groupe, même envoyé avec son vrai numéro.
    r = sync(client, ops=[nouveau_message(groupe=perso["id"], texte="Merci")])
    assert r["refus"] == [] and len(r["messages"]) == 3
    assert sync(client, sub="julie")["ids_messages"] == []


def test_message_refuse(client, photos):
    gid, julie = bande_avec_julie(client)
    so = nouvelle_sortie(gid, participants=[julie])
    sync(client, ops=[so])
    for mauvais in (nouveau_message(groupe=gid, texte="  "), nouveau_message(groupe=gid, nature="son"),
                    nouveau_message(groupe=gid, nature="point", lat=95, lon=6),
                    nouveau_message(groupe=gid, nature="photo", photo=str(uuid.uuid4())),
                    nouveau_message(groupe=str(uuid.uuid4()))):
        assert sync(client, ops=[mauvais])["refus"], mauvais
    assert sync(client, sub="luc", ops=[nouveau_message(sortie=so["sortie"])])["refus"]


def test_reponse_de_bud(client, photos):
    gid, julie = bande_avec_julie(client)
    question = nouveau_message(groupe=gid, texte="Bud, quel week-end ?")
    reponse = nouveau_message(groupe=gid, texte="Le 14, vous êtes 4.", bud=True)
    r = sync(client, ops=[question, reponse])
    assert r["refus"] == []
    assert [m["bud"] for m in r["messages"]] == [False, True]


def test_repondre_modifier_supprimer_reagir(client, photos):
    """Comme la messagerie d'AppBase (§5.6) : répondre, modifier 15 min, supprimer chez tous, réagir, coches."""
    gid, julie = bande_avec_julie(client)
    m1 = nouveau_message(groupe=gid, texte="On part à 7 h ?")
    r = sync(client, ops=[m1])
    moi = r["moi"]
    rep = {**nouveau_message(groupe=gid, texte="Plutôt 6 h"), "repond_a": m1["message"]}
    ailleurs = {**nouveau_message(groupe=gid, texte="?"), "repond_a": str(uuid.uuid4())}
    rj = sync(client, sub="julie", ops=[rep, ailleurs,
                                         {"id": "r", "type": "reagir", "message": m1["message"], "emoji": "👍"},
                                         {"id": "r2", "type": "reagir", "message": m1["message"], "emoji": "❤️"},  # remplace
                                         {"id": "m", "type": "modifier_message", "message": m1["message"], "texte": "pirate"}])
    assert len(rj["refus"]) == 1  # Julie ne modifie pas mon message
    par_id = {m["id"]: m for m in rj["messages"]}
    assert par_id[rep["message"]]["repond_a"] == m1["message"] and par_id[ailleurs["message"]]["repond_a"] is None
    assert par_id[m1["message"]]["reactions"] == [{"qui": julie, "emoji": "❤️"}]
    # Je corrige mon message ; Julie retire sa réaction ; elle a lu jusqu'à sa réponse.
    sync(client, sub="julie", ops=[{"id": "r3", "type": "reagir", "message": m1["message"], "emoji": ""},
                                   {"id": "l", "type": "lu", "cle": gid, "jusqu": par_id[rep["message"]]["cree_le"]}])
    r = sync(client, ops=[{"id": "e", "type": "modifier_message", "message": m1["message"], "texte": "On part à 6 h 30 ?"}])
    m = next(m for m in r["messages"] if m["id"] == m1["message"])
    assert m["texte"] == "On part à 6 h 30 ?" and m["edite"] and m["reactions"] == []
    lj = next(x for x in r["lectures"] if x["qui"] == julie)
    assert lj["lus"][gid] == par_id[rep["message"]]["cree_le"] and lj["vu_le"]
    assert all(x["qui"] != moi for x in r["lectures"])
    # Plus de 15 minutes après : plus modifiable.
    import modeles
    from datetime import timedelta
    import serveur
    with serveur.Sessions() as s:
        x = s.get(modeles.MessageBuddy, uuid.UUID(m1["message"]))
        x.cree_le = x.cree_le - timedelta(minutes=16)
        s.commit()
    assert sync(client, ops=[{"id": "t", "type": "modifier_message", "message": m1["message"], "texte": "trop tard"}])["refus"]
    # L'admin du groupe supprime le message de Julie (modération).
    r = sync(client, ops=[{"id": "s", "type": "retirer_message", "message": rep["message"]}])
    assert r["refus"] == [] and next(m for m in r["messages"] if m["id"] == rep["message"])["supprime"]


def test_discussion_a_deux(client, photos):
    """Comme AppBase : toujours la même discussion pour deux buddies ; seulement entre buddies d'une même bande."""
    gid, julie = bande_avec_julie(client)
    moi = sync(client)["moi"]
    r = sync(client, ops=[{"id": "d", "type": "duo", "buddy": julie}] * 2)
    duos = [g for g in r["groupes"] if g["nature"] == "duo"]
    assert r["refus"] == [] and len(duos) == 1 and {m["id"] for m in duos[0]["membres"]} == {moi, julie}
    rj = sync(client, sub="julie", ops=[{"id": "d", "type": "duo", "buddy": moi}])
    assert [g["id"] for g in rj["groupes"] if g["nature"] == "duo"] == [duos[0]["id"]]
    sync(client, sub="luc")
    luc = sync(client, sub="luc")["moi"]
    assert sync(client, ops=[{"id": "l", "type": "duo", "buddy": luc}])["refus"]
    # « écrit… » : Julie tape, je le vois ; Luc ne peut pas écrire dans notre discussion.
    assert client.post("/buddies/ecrit", headers=entete(sub="julie"), json={"cle": duos[0]["id"]}).status_code == 200
    assert sync(client)["ecrivent"] == [{"cle": duos[0]["id"], "qui": julie}]
    assert sync(client, sub="julie")["ecrivent"] == []
    assert client.post("/buddies/ecrit", headers=entete(sub="luc"), json={"cle": duos[0]["id"]}).status_code == 404


def test_sondage_fichier_transferer(client, photos):
    """Étape 3 (§7.13) : sondage (voter, changer d'avis), fichier envoyé puis lu, transféré dans une autre conversation."""
    gid, julie = bande_avec_julie(client)
    autre = nouveau_groupe("Escalade")
    sondage = {**nouveau_message(groupe=gid, nature="sondage", texte=""),
               "sondage": {"question": "Samedi ?", "options": ["Belledonne", " belledonne ", "Chartreuse", ""], "multiple": False}}
    doc = str(uuid.uuid4())
    fichier = {**nouveau_message(groupe=gid, nature="fichier", texte="Le topo"),
               "fichier": {"id": doc, "nom": "topo.pdf", "mime": "application/pdf", "taille": 5}}
    trop = {**nouveau_message(groupe=gid, nature="fichier", texte=""),
            "fichier": {"id": str(uuid.uuid4()), "nom": "film.mov", "mime": "video/quicktime", "taille": 200 * 1024 * 1024}}
    r = sync(client, ops=[autre, sondage, fichier, trop, {**nouveau_message(groupe=gid, nature="sondage", texte=""), "sondage": {"question": "?", "options": ["a"]}}])
    assert len(r["refus"]) == 2
    sd = next(m for m in r["messages"] if m["id"] == sondage["message"])["sondage"]
    assert sd == {"question": "Samedi ?", "multiple": False, "options": ["Belledonne", "Chartreuse"], "votes": []}
    # Julie vote, change d'avis ; deux réponses : refusé (une seule permise).
    rj = sync(client, sub="julie", ops=[{"id": "v", "type": "voter", "message": sondage["message"], "options": [0]},
                                         {"id": "v2", "type": "voter", "message": sondage["message"], "options": [1]},
                                         {"id": "v3", "type": "voter", "message": sondage["message"], "options": [0, 1]}])
    assert len(rj["refus"]) == 1
    assert next(m for m in rj["messages"] if m["id"] == sondage["message"])["sondage"]["votes"] == [{"qui": julie, "option": 1}]
    # Le fichier : Julie ne peut pas l'envoyer à ma place ; moi, oui (pas plus gros qu'annoncé) ; elle le lit.
    assert client.put(f"/buddies/fichiers/{doc}", headers=entete(sub="julie"), content=b"%PDF-").status_code == 403
    assert client.put(f"/buddies/fichiers/{doc}", headers=entete(sub="seb"), content=b"%PDF-trop").status_code == 413
    assert client.put(f"/buddies/fichiers/{doc}", headers=entete(sub="seb"), content=b"%PDF-").status_code == 200
    lu = client.get(f"/buddies/fichiers/{doc}", headers=entete(sub="julie"))
    assert lu.status_code == 200 and lu.content == b"%PDF-" and lu.headers["content-type"] == "application/pdf"
    assert next(m for m in sync(client)["messages"] if m["id"] == fichier["message"])["fichier"]["envoye"] is True
    # Luc ne le lit pas ; je le transfère dans « Escalade » (Julie n'y est pas : elle le lit toujours par l'autre).
    assert client.get(f"/buddies/fichiers/{doc}", headers=entete(sub="luc")).status_code == 404
    tr = {**nouveau_message(groupe=autre["groupe"], nature="fichier", texte="Le topo"), "fichier": {"id": doc}, "transfere": True}
    r = sync(client, ops=[tr])
    m = next(m for m in r["messages"] if m["id"] == tr["message"])
    assert r["refus"] == [] and m["transfere"] and m["fichier"]["nom"] == "topo.pdf"
    # Julie ne peut pas transférer un fichier qu'elle ne voit pas.
    assert sync(client, sub="luc", ops=[{**nouveau_message(groupe="me-time", nature="fichier"), "fichier": {"id": doc}}])["refus"]


def test_annuler_un_buddy_time(client, photos):
    gid, julie = bande_avec_julie(client)
    so = nouvelle_sortie(gid, participants=[julie])
    r = sync(client, ops=[so])
    assert so["sortie"] in r["ids_sorties"]
    # Julie ne peut pas l'annuler ; celui qui l'a créé, oui (et rejouer ne change rien).
    assert sync(client, sub="julie", ops=[{"id": "a", "type": "retirer_sortie", "sortie": so["sortie"]}])["refus"]
    r = sync(client, ops=[{"id": "b", "type": "retirer_sortie", "sortie": so["sortie"]}] * 2)
    assert r["refus"] == [] and so["sortie"] not in r["ids_sorties"]
    # Une sortie qui a déjà servi reste.
    so2 = nouvelle_sortie(gid)
    sync(client, ops=[so2, nouveau_message(sortie=so2["sortie"])])
    assert sync(client, ops=[{"id": "c", "type": "retirer_sortie", "sortie": so2["sortie"]}])["refus"]


def test_bud_supprime_un_buddy_time(client, photos):
    """§7.12 : supprimer une sortie qui a déjà servi (caché de tous), puis « Annuler » le remet avec son contenu."""
    gid, julie = bande_avec_julie(client)
    so = nouvelle_sortie(gid, participants=[julie])
    msg = nouveau_message(sortie=so["sortie"])
    sync(client, ops=[so, msg])
    sup = {"id": "s", "type": "supprimer_sortie", "sortie": so["sortie"]}
    # Julie n'est ni la créatrice ni admin : refusé.
    assert sync(client, sub="julie", ops=[sup])["refus"]
    r = sync(client, ops=[sup, sup])
    assert r["refus"] == [] and so["sortie"] not in r["ids_sorties"]
    assert so["sortie"] not in sync(client, sub="julie")["ids_sorties"]
    # Plus rien ne s'y ajoute tant qu'il est supprimé.
    assert sync(client, ops=[nouveau_message(sortie=so["sortie"])])["refus"]
    r = sync(client, ops=[{"id": "r", "type": "remettre_sortie", "sortie": so["sortie"]}])
    assert r["refus"] == [] and so["sortie"] in r["ids_sorties"]
    assert any(m["id"] == msg["message"] for m in r["messages"])
    assert so["sortie"] in sync(client, sub="julie")["ids_sorties"]


def test_renommer_un_buddy_group(client):
    gid, julie = bande_avec_julie(client)
    assert sync(client, sub="julie", ops=[{"id": "v", "type": "renommer_groupe", "groupe": gid, "nom": " "}])["refus"]
    sync(client, sub="julie", ops=[{"id": "n", "type": "renommer_groupe", "groupe": gid, "nom": "La Ciotat  ski club"}])
    assert next(g for g in sync(client)["groupes"] if g["id"] == gid)["nom"] == "La Ciotat ski club"
    assert sync(client, sub="luc", ops=[{"id": "l", "type": "renommer_groupe", "groupe": gid, "nom": "Pirate"}])["refus"]


def test_renommer_un_buddy_time(client):
    gid, julie = bande_avec_julie(client)
    so = nouvelle_sortie(gid, participants=[julie])
    sync(client, ops=[so])
    # Un participant peut changer le nom ; vide : refusé.
    assert sync(client, sub="julie", ops=[{"id": "v", "type": "renommer_sortie", "sortie": so["sortie"], "nom": "  "}])["refus"]
    r = sync(client, sub="julie", ops=[{"id": "n", "type": "renommer_sortie", "sortie": so["sortie"], "nom": " Raquettes  au Queyras "}])
    assert r["refus"] == []
    assert next(x for x in sync(client)["sorties"] if x["id"] == so["sortie"])["nom"] == "Raquettes au Queyras"
    # Quelqu'un qui ne le voit pas : refusé.
    assert sync(client, sub="luc", ops=[{"id": "l", "type": "renommer_sortie", "sortie": so["sortie"], "nom": "Pirate"}])["refus"]


def test_notification_des_nouveaux_messages(client, monkeypatch):
    """Étape 4 (§7.13) : un nouveau message prévient les autres (pas l'auteur), une seule fois, même renvoyé."""
    import appels
    envois = []
    monkeypatch.setattr(appels, "sonner", lambda _S, qui, data, ttl="45s": envois.append((sorted(map(str, qui)), data, ttl)))
    gid, julie = bande_avec_julie(client)
    moi = sync(client)["moi"]
    envois.clear()
    m = nouveau_message(groupe=gid, texte="On part à 7 h ?")
    sync(client, ops=[m])
    sync(client, ops=[m])  # renvoyé (réseau coupé avant la réponse) : pas de deuxième notification
    assert len(envois) == 1
    qui, data, ttl = envois[0]
    assert qui == [julie] and ttl == "86400s"
    assert {k: data[k] for k in ("type", "cle", "groupe", "sortie", "titre", "de", "texte", "duo")} == {
        "type": "message", "cle": gid, "groupe": gid, "sortie": "", "titre": "Ski du dimanche", "de": "seb", "texte": "On part à 7 h ?", "duo": ""}
    # À deux : le titre est le nom de l'auteur.
    duo = next(g for g in sync(client, sub="julie", ops=[{"id": "d", "type": "duo", "buddy": moi}])["groupes"] if g["nature"] == "duo")
    envois.clear()
    sync(client, sub="julie", ops=[nouveau_message(groupe=duo["id"], nature="point", texte="", lon=6.8, lat=44.6)])
    assert envois[0][0] == [moi] and envois[0][1]["titre"] == envois[0][1]["de"] and envois[0][1]["duo"] == "1"
    assert envois[0][1]["texte"] == "📍 est ici"


def test_iban_et_wero_seulement_pour_qui_doit(client):
    """Seb, 26/11 : l'IBAN et le Wero de Julie ne vont qu'aux buddies de la sortie qui lui doivent de l'argent."""
    gid, julie = bande_avec_julie(client)
    so = nouvelle_sortie(gid, participants=[julie])
    seb = sync(client, ops=[so])["moi"]
    client.put("/moi", headers=entete(sub="julie"), json={"iban": "FR76 3000 6000 0112 3456 7890 189", "wero": True,
                                                           "telephone": "06 11 22 33 44"})
    assert sync(client)["paiements"] == {}  # pas encore de dépense
    sync(client, sub="julie", ops=[nouvelle_depense(so["sortie"], julie, [seb, julie])])
    p = sync(client)["paiements"]
    assert p == {so["sortie"]: {julie: {"iban": "FR7630006000011234567890189", "wero": "06 11 22 33 44"}}}
    assert sync(client, sub="julie")["paiements"] == {}  # Julie ne doit rien
    assert sync(client, sub="luc")["paiements"] == {}  # pas de la sortie
    # Numéro Wero différent du portable ; sans la case, plus de Wero.
    client.put("/moi", headers=entete(sub="julie"), json={"wero_numero": "julie@exemple.fr"})
    assert sync(client)["paiements"][so["sortie"]][julie]["wero"] == "julie@exemple.fr"
    client.put("/moi", headers=entete(sub="julie"), json={"wero": False})
    assert "wero" not in sync(client)["paiements"][so["sortie"]][julie]
    # Une fois remboursée (dépense inverse), Seb ne voit plus rien.
    sync(client, ops=[nouvelle_depense(so["sortie"], seb, [julie], montant=12000, titre="Remboursement")])
    assert sync(client)["paiements"] == {}


def test_push_silencieux_voiture_et_position(client, monkeypatch):
    """Seb, 27/11 : garer, enlever la voiture, allumer ou éteindre sa position = push « synchro » aux membres de mes
    groupes ; une position toutes les 5 min ou une voiture renvoyée, rien."""
    import appels
    envois = []
    monkeypatch.setattr(appels, "sonner", lambda _S, qui, data, ttl="45s": envois.append((sorted(map(str, qui)), data)))
    gid, julie = bande_avec_julie(client)
    sync(client)
    envois.clear()
    v = op("voiture", garee=True, lat=44.61, lon=6.71, garee_le=T0, jusqu=T0 + 3600_000)
    sync(client, ops=[v])
    sync(client, ops=[v])  # renvoyée : rien
    sync(client, ops=[op("voiture", garee=False, quand=T0 + 60_000)])
    sync(client, ops=[op("epingle", groupe=gid, enfoncee=True, quand=T0, jusqu=T0 + 3600_000)])
    sync(client, ops=[op("position", groupe=gid, lat=44.6, lon=6.7, prise_le=T0 + 60_000)])  # rien
    sync(client, ops=[op("epingle", groupe=gid, enfoncee=False, quand=T0 + 120_000)])
    assert envois == [([julie], {"type": "synchro"})] * 4


def test_voiture_garee_vue_par_les_buddies(client):
    gid, julie = bande_avec_julie(client)
    seb = sync(client)["moi"]
    v = op("voiture", garee=True, lat=44.61, lon=6.71, garee_le=T0, jusqu=T0 + 5 * 24 * 3600_000)
    assert sync(client, ops=[v, v])["refus"] == []
    w, = sync(client, sub="julie")["voitures"]
    assert (w["qui"], w["lat"], w["lon"], w["garee_le"], w["jusqu"]) == (seb, 44.61, 6.71, T0, T0 + 24 * 3600_000)
    assert sync(client, sub="luc")["voitures"] == []  # pas dans mes groupes
    # Enlevée : elle reste dans la liste, finie (le téléphone ne la montre plus).
    sync(client, ops=[op("voiture", garee=False, quand=T0 + 60_000)])
    w, = sync(client, sub="julie")["voitures"]
    assert w["jusqu"] == T0 + 60_000


def test_voiture_garee_avec_qui(client):
    """Seb, 5/12 : « avec qui » d'abord ; seuls le groupe ou la sortie choisis voient la voiture, avec son mot."""
    gid, julie = bande_avec_julie(client)
    v = op("voiture", garee=True, lat=44.61, lon=6.71, garee_le=T0, jusqu=T0 + 3600_000, groupe=gid, texte="  Parking  du haut ")
    assert sync(client, ops=[v])["refus"] == []
    w, = sync(client, sub="julie")["voitures"]
    assert (w["groupe"], w["sortie"], w["texte"]) == (gid, None, "Parking du haut")
    # Garée pour une sortie où Julie n'est pas : elle ne la voit plus.
    so = nouvelle_sortie(gid, participants=[])
    sync(client, ops=[so, op("voiture", garee=True, lat=44.62, lon=6.72, garee_le=T0 + 60_000, jusqu=T0 + 3600_000, sortie=so["sortie"])])
    assert sync(client, sub="julie")["voitures"] == []
    w, = sync(client)["voitures"]
    assert w["sortie"] == so["sortie"] and w["texte"] is None


def test_ma_voiture_marque_modele_silhouette_couleur(client):
    """Seb, 27/11 : chacun sa voiture sur la carte. Marque et modèle, silhouette et couleur du profil partent avec la
    voiture garée chez les buddies ; vide = effacé (la voiture rouge d'avant)."""
    gid, julie = bande_avec_julie(client)
    r = client.put("/moi", headers=entete(sub="seb"), json={"voiture_modele": " Dacia  Duster ", "voiture_forme": "suv", "voiture_couleur": "bleu"})
    assert r.status_code == 200 and (r.json()["voiture_modele"], r.json()["voiture_forme"], r.json()["voiture_couleur"]) == ("Dacia Duster", "suv", "bleu")
    assert client.put("/moi", headers=entete(sub="seb"), json={"voiture_forme": "fusee"}).status_code == 422
    assert client.put("/moi", headers=entete(sub="seb"), json={"voiture_couleur": "#ff0000"}).status_code == 422
    sync(client, ops=[op("voiture", garee=True, lat=44.61, lon=6.71, garee_le=T0, jusqu=T0 + 3600_000)])
    w, = sync(client, sub="julie")["voitures"]
    assert (w["modele"], w["forme"], w["couleur"]) == ("Dacia Duster", "suv", "bleu")
    client.put("/moi", headers=entete(sub="seb"), json={"voiture_modele": "", "voiture_forme": "", "voiture_couleur": ""})
    w, = sync(client, sub="julie")["voitures"]
    assert (w["modele"], w["forme"], w["couleur"]) == (None, None, None)


def test_ma_voiture_energie_conso_usure(client):
    """Seb, 5/12 : énergie, consommation et pourcentage d'usure de ma voiture, pour les frais aux 100 km.
    Gardés dans mon profil, pas envoyés aux buddies ; vide = effacé."""
    gid, julie = bande_avec_julie(client)
    r = client.put("/moi", headers=entete(sub="seb"), json={"voiture_energie": "diesel", "voiture_conso": 6.8, "voiture_usure": 15})
    assert r.status_code == 200 and (r.json()["voiture_energie"], r.json()["voiture_conso"], r.json()["voiture_usure"]) == ("diesel", 6.8, 15)
    assert client.put("/moi", headers=entete(sub="seb"), json={"voiture_energie": "kerosene"}).status_code == 422
    assert client.put("/moi", headers=entete(sub="seb"), json={"voiture_conso": -1}).status_code == 422
    assert client.put("/moi", headers=entete(sub="seb"), json={"voiture_usure": 500}).status_code == 422
    sync(client, ops=[op("voiture", garee=True, lat=44.61, lon=6.71, garee_le=T0, jusqu=T0 + 3600_000)])
    w, = sync(client, sub="julie")["voitures"]
    assert "conso" not in w and "energie" not in w and "usure" not in w
    r = client.put("/moi", headers=entete(sub="seb"), json={"voiture_energie": "", "voiture_conso": 0, "voiture_usure": 0})
    assert (r.json()["voiture_energie"], r.json()["voiture_conso"], r.json()["voiture_usure"]) == (None, None, 0)


def test_buddy_count_de_groupe_ferme_et_supprime(client):
    gid, julie = bande_avec_julie(client)
    seb = sync(client)["moi"]
    cid = str(uuid.uuid4())
    assert sync(client, ops=[op("buddy_count", count=cid, groupe=gid, nom="Cagnotte saison")])["refus"] == []
    d = op("depense", depense=str(uuid.uuid4()), count=cid, titre="Minibus", montant=34000, paye_par=seb, pour=[seb, julie], jour="2026-11-26")
    assert sync(client, ops=[d])["refus"] == []
    r = sync(client, sub="julie")
    c, = r["counts"]
    assert (c["groupe"], c["nom"], c["ferme"], c["supprime"]) == (gid, "Cagnotte saison", False, False)
    x, = r["depenses"]
    assert (x["count"], x["sortie"], x["montant"]) == (cid, None, 34000)
    # Julie doit 170 € à Seb : elle voit comment le rembourser si Seb a renseigné son IBAN (rien ici).
    assert r["paiements"] == {}
    # Supprimé : seulement un admin (Julie est membre, Seb admin).
    assert sync(client, sub="julie", ops=[op("buddy_count", count=cid, supprime=True)])["refus"]
    assert sync(client, ops=[op("buddy_count", count=cid, supprime=True)])["refus"] == []
    assert sync(client, sub="julie")["counts"][0]["supprime"] is True
    assert sync(client, sub="luc")["counts"] == []


def test_buddy_count_ferme_par_un_ancien_telephone_reste_ouvert(client):
    """Seb, 26 novembre : plus d'ouvert/fermé ; un Buddy count fermé avant (ou par un vieux téléphone) prend toujours des dépenses."""
    gid, julie = bande_avec_julie(client)
    so = nouvelle_sortie(gid, participants=[julie])
    seb = sync(client, ops=[so])["moi"]
    sid = so["sortie"]
    sync(client, ops=[op("buddy_count", count=str(uuid.uuid4()), sortie=sid, ferme=True)])
    d = op("depense", depense=str(uuid.uuid4()), sortie=sid, titre="Gîte", montant=1000, paye_par=seb, pour=[seb], jour="2026-11-26")
    assert sync(client, ops=[d])["refus"] == []
    assert sync(client, ops=[op("retirer_depense", depense=d["depense"])])["refus"] == []


def test_supprimer_un_groupe_reserve_aux_admins(client):
    """Seb, 26 novembre : un admin supprime un groupe (appui long) ; caché de tous avec ses sorties, rien n'est effacé."""
    gid, julie = bande_avec_julie(client)
    so = nouvelle_sortie(gid, participants=[julie])
    sync(client, ops=[so])
    sup = {"id": "s", "type": "supprimer_groupe", "groupe": gid}
    assert sync(client, sub="julie", ops=[sup])["refus"][0]["raison"] == "Réservé aux admins du groupe"
    r = sync(client, ops=[sup, sup])
    assert r["refus"] == [] and gid not in r["ids"] and r["ids_sorties"] == []
    j = sync(client, sub="julie")
    assert gid not in j["ids"] and j["ids_sorties"] == []
    # Plus rien n'y entre : ni sortie, ni invitation.
    assert sync(client, ops=[nouvelle_sortie(gid)])["refus"]
    assert sync(client, sub="luc", ops=[{"id": "l", "type": "rejoindre", "code": "CodeSecret0123456789"}])["refus"]


def test_j_ai_paye_puis_ok_recu(client, monkeypatch):
    """Seb, 26 novembre : Julie dit avoir payé Seb ; Seb est prévenu ; « OK, reçu » solde la dette, « Pas reçu » l'efface."""
    import appels
    sonne = []
    monkeypatch.setattr(appels, "sonner", lambda S, qui, data, ttl="45s": sonne.append((qui, data)))
    gid, julie = bande_avec_julie(client)
    so = nouvelle_sortie(gid, participants=[julie])
    seb = sync(client, ops=[so])["moi"]
    sid = so["sortie"]
    gite = op("depense", depense=str(uuid.uuid4()), sortie=sid, titre="Gîte", montant=34000, paye_par=seb, pour=[seb, julie], jour="2026-11-26")
    sync(client, ops=[gite])
    p = op("paye", depense=str(uuid.uuid4()), sortie=sid, a=seb, montant=17000, moyen="virement", jour="2026-11-26")
    assert sync(client, sub="julie", ops=[p])["refus"] == []
    assert [str(q) for q in sonne[-1][0]] == [seb] and sonne[-1][1]["texte"] == "dit t'avoir payé 170 € par virement"
    r = sync(client)
    x = next(d for d in r["depenses"] if d["id"] == p["depense"])
    assert (x["remb"], x["moyen"], x["paye_par"], x["pour"]) == ("annonce", "virement", julie, [seb])
    # Julie ne confirme pas à la place de Seb ; on ne change pas un remboursement comme une dépense.
    assert sync(client, sub="julie", ops=[op("recu", depense=p["depense"], ok=True)])["refus"]
    assert sync(client, sub="julie", ops=[op("depense", depense=p["depense"], sortie=sid, titre="x", montant=1, paye_par=julie, pour=[seb])])["refus"]
    assert sync(client, ops=[op("recu", depense=p["depense"], ok=True)])["refus"] == []
    assert next(d for d in sync(client)["depenses"] if d["id"] == p["depense"])["remb"] == "recu"
    assert [str(q) for q in sonne[-1][0]] == [julie] and sonne[-1][1]["texte"] == "a bien reçu tes 170 €"
    # Un autre « J'ai payé », refusé par Seb : il disparaît et Julie est prévenue.
    p2 = op("paye", depense=str(uuid.uuid4()), sortie=sid, a=seb, montant=500, moyen="wero")
    assert sync(client, sub="julie", ops=[p2])["refus"] == []
    assert sync(client, ops=[op("recu", depense=p2["depense"], ok=False)])["refus"] == []
    assert p2["depense"] not in sync(client)["ids_depenses"]
    assert [str(q) for q in sonne[-1][0]] == [julie] and sonne[-1][1]["texte"] == "n'a pas reçu tes 5 €"
    # On ne se rembourse pas soi-même.
    assert sync(client, ops=[op("paye", depense=str(uuid.uuid4()), sortie=sid, a=seb, montant=100)])["refus"]


def test_notifications_partages_et_pas_bud(client, monkeypatch):
    """Seb, 26 novembre : notifications pour une trace partagée, des photos ajoutées (une par synchro) ; pas pour Bud."""
    import appels
    import buddies
    sonne = []
    monkeypatch.setattr(appels, "sonner", lambda S, qui, data, ttl="45s": sonne.append(([str(q) for q in qui], data["texte"])))
    gid, julie = bande_avec_julie(client)
    so = nouvelle_sortie(gid, participants=[julie])
    sync(client, ops=[so])
    sonne.clear()
    t = op("partager_trace", trace=str(uuid.uuid4()), sortie=so["sortie"], nom="Col du Lautaret", ligne=[[6.4, 45.0], [6.41, 45.01]])
    sync(client, ops=[t])
    assert sonne == [([julie], "a partagé la trace « Col du Lautaret »")]
    sonne.clear()
    sync(client, ops=[nouvelle_photo(so["sortie"]) | {"id": str(uuid.uuid4()), "photo": str(uuid.uuid4())} for _ in range(3)])
    assert sonne == [([julie], "a ajouté 3 photos à l'album")]


def test_invitation_par_mail(client, monkeypatch):
    """Seb, 26/11 : le serveur envoie l'invitation par mail (Brevo) ; « Renvoyer » si elle n'est pas partie."""
    import mails
    envoyes = []
    monkeypatch.setattr(mails, "en_arriere_plan", lambda tache: tache())
    monkeypatch.setattr(mails, "envoyer", lambda a, sujet, texte, html, **k: envoyes.append((a, sujet, texte, k)))
    op = nouveau_groupe("Crapahuteurs")
    inv = invitation(op["groupe"], code="MailSecret0123456789", canal="mail")
    inv["contact"] = "julie@exemple.fr"
    r = sync(client, ops=[op, inv])
    (a, sujet, texte, k), = envoyes
    assert a == "julie@exemple.fr" and "« Crapahuteurs »" in sujet
    assert "Salut Julie" in texte and "/api/i?c=MailSecret0123456789" in texte and "le groupe" in texte
    assert "bande" not in texte
    r = sync(client)
    assert par_nom(r, "Crapahuteurs")["invitations"][0]["mail"] == "envoye"

    def refuse(*a, **k):
        raise RuntimeError("Brevo refuse")
    monkeypatch.setattr(mails, "envoyer", refuse)
    sync(client, ops=[{"id": str(uuid.uuid4()), "type": "renvoyer_mail", "invitation": inv["invitation"]}])
    assert par_nom(sync(client), "Crapahuteurs")["invitations"][0]["mail"] == "erreur"


def test_invitation_par_sms_sans_mail(client, monkeypatch):
    import mails
    monkeypatch.setattr(mails, "en_arriere_plan", lambda tache: (_ for _ in ()).throw(AssertionError("pas de mail")))
    op = nouveau_groupe()
    r = sync(client, ops=[op, invitation(op["groupe"])])
    assert par_nom(r, "Ski du dimanche")["invitations"][0]["mail"] is None


def test_inviter_un_ami_a_installer_l_appli(client, monkeypatch):
    """Profil › Inviter un ami (Seb, 26/11) : un mail avec le lien de téléchargement, sans groupe."""
    import mails
    envoyes = []
    monkeypatch.setattr(mails, "envoyer", lambda a, sujet, texte, html, **k: envoyes.append((a, sujet, texte)))
    r = client.post("/inviter-appli", headers=entete(), json={"nom": "Paul", "email": "paul@exemple.fr"})
    assert r.status_code == 200, r.text
    (a, sujet, texte), = envoyes
    assert a == "paul@exemple.fr" and "Salut Paul" in texte and "mountainbuddies.silvaplana.cloud/app/apk/" in texte and "bien plus encore" in texte
    assert client.post("/inviter-appli", headers=entete(), json={"email": "pas-une-adresse"}).status_code == 409


def test_planning_dans_la_messagerie(client):
    """Un planning en carte dans le fil (§7.28) : seulement un planning du groupe de la conversation ; supprimé, la carte s'en va."""
    gid, julie = bande_avec_julie(client)
    autre = nouveau_groupe("Escalade")
    pl, ailleurs = nouveau_planning(gid), nouveau_planning(autre["groupe"])
    bon = nouveau_message(groupe=gid, nature="planning", texte="", planning=pl["planning"])
    faux = nouveau_message(groupe=gid, nature="planning", texte="", planning=ailleurs["planning"])
    r = sync(client, ops=[autre, pl, ailleurs, bon, faux])
    assert len(r["refus"]) == 1
    m = next(x for x in sync(client, sub="julie")["messages"] if x["id"] == bon["message"])
    assert (m["nature"], m["planning"], m["texte"]) == ("planning", pl["planning"], pl["nom"])
    sync(client, ops=[{"id": "x", "type": "retirer_message", "message": bon["message"]}])
    m = next(x for x in sync(client, sub="julie")["messages"] if x["id"] == bon["message"])
    assert m["supprime"] and m["planning"] is None


def test_lien_avec_approbation(client):
    """Seb, 27/11 (§7.29) : le lien « un admin accepte » ne périme pas ; celui qui le touche fait une demande."""
    op = nouveau_groupe()
    lien = {**invitation(op["groupe"], canal="qr", nom=""), "approbation": True}
    g = par_nom(sync(client, ops=[op, lien]), "Ski du dimanche")
    assert g["invitations"][0]["approbation"] is True
    a = client.get("/invitations/CodeSecret0123456789").json()
    assert a["approbation"] is True and a["membres"] == 1
    r = sync(client, sub="julie", ops=[{"id": "j", "type": "rejoindre", "code": "CodeSecret0123456789"}])
    assert r["groupes"] == [] and r["demandes"] == [{"groupe": op["groupe"], "nom": "Ski du dimanche"}]
    julie = r["moi"]
    g = par_nom(sync(client), "Ski du dimanche")
    assert [d["id"] for d in g["demandes"]] == [julie] and len(g["membres"]) == 1
    # Julie ne peut pas s'accepter elle-même ; Seb (admin) accepte.
    assert sync(client, sub="julie", ops=[{"id": "x", "type": "accepter_demande", "groupe": op["groupe"], "buddy": julie, "oui": True}])["refus"]
    g = par_nom(sync(client, ops=[{"id": "a", "type": "accepter_demande", "groupe": op["groupe"], "buddy": julie, "oui": True}]), "Ski du dimanche")
    assert g["demandes"] == [] and len(g["membres"]) == 2
    assert sync(client, sub="julie")["demandes"] == []
    # Refuser : la demande disparaît, Luc n'entre pas.
    sync(client, sub="luc", ops=[{"id": "l", "type": "rejoindre", "code": "CodeSecret0123456789"}])
    luc = par_nom(sync(client), "Ski du dimanche")["demandes"][0]["id"]
    g = par_nom(sync(client, ops=[{"id": "b", "type": "accepter_demande", "groupe": op["groupe"], "buddy": luc}]), "Ski du dimanche")
    assert g["demandes"] == [] and len(g["membres"]) == 2


def test_admin_qui_reinstalle_et_touche_son_lien(client):
    """Le test de Seb (27/11) : il désinstalle, réinstalle depuis son lien direct : il retrouve son groupe, sans erreur."""
    op = nouveau_groupe()
    sync(client, ops=[op, invitation(op["groupe"], canal="qr", nom="")])
    r = sync(client, ops=[{"id": "re", "type": "rejoindre", "code": "CodeSecret0123456789"}])
    g = par_nom(r, "Ski du dimanche")
    assert r["refus"] == [] and [m["role"] for m in g["membres"]] == ["admin_principal"]


def test_page_du_lien_pour_whatsapp(client):
    op = nouveau_groupe()
    sync(client, ops=[op, invitation(op["groupe"], canal="qr", nom="")])
    h = client.get("/i?c=CodeSecret0123456789&p=abc").text
    assert 'og:title" content="seb t&#x27;invite dans « Ski du dimanche »"' in h
    assert "/?c=CodeSecret0123456789&amp;p=abc" in h and "img/logo.png" in h
    assert 'og:title" content="Mountain Buddies"' in client.get("/i?c=inconnu").text


def test_page_du_lien_de_planning(client):
    """Seb, 27/11 : un lien de planning n'affiche pas « t'invite dans » ni le grand logo."""
    op = nouveau_groupe()
    pl = nouveau_planning(op["groupe"])
    sync(client, ops=[op, pl, invitation(op["groupe"], canal="qr", nom="")])
    h = client.get(f"/i?c=CodeSecret0123456789&p={pl['planning']}").text
    assert f'og:title" content="Planning « {pl["nom"]} » · Ski du dimanche"' in h
    assert "invite" not in h and "img/logo.png" not in h
    assert f"&amp;p={pl['planning']}" in h


def test_notifications_arrivee_et_demande(client, monkeypatch):
    """Seb, 27/11 : on est prévenu quand quelqu'un rejoint le groupe ; les admins, d'une demande ; le demandeur, de l'accord."""
    import appels
    sonne = []
    monkeypatch.setattr(appels, "sonner", lambda S, qui, data, ttl="45s": sonne.append(([str(q) for q in qui], data["texte"])))
    op = nouveau_groupe()
    seb = sync(client, ops=[op, invitation(op["groupe"], canal="qr", nom="")])["moi"]
    sonne.clear()
    julie = sync(client, sub="julie", ops=[{"id": "j", "type": "rejoindre", "code": "CodeSecret0123456789"}])["moi"]
    assert sonne == [([seb], "a rejoint le groupe")]
    sonne.clear()
    sync(client, sub="julie", ops=[{"id": "j2", "type": "rejoindre", "code": "CodeSecret0123456789"}])  # déjà dedans
    assert sonne == []
    lien = {**invitation(op["groupe"], code="CodeAccord0123456789", canal="qr", nom=""), "approbation": True}
    sync(client, ops=[lien])
    sonne.clear()
    luc = sync(client, sub="luc", ops=[{"id": "l", "type": "rejoindre", "code": "CodeAccord0123456789"}])["moi"]
    assert sonne == [([seb], "demande à entrer dans le groupe")]
    sonne.clear()
    sync(client, ops=[{"id": "a", "type": "accepter_demande", "groupe": op["groupe"], "buddy": luc, "oui": True}])
    assert sonne == [([luc], "t'a fait entrer dans le groupe")]


# ---------------------------------------------------------------- cas limites de la synchro (audit du 27/11)

def test_epingle_rejouee_en_retard_n_ecrase_pas_la_plus_recente(client):
    """Deux téléphones du même compte : la file du premier (enfoncer puis relever, à T0) arrive après que le second a
    enfoncé l'épingle à T0 + 1 h. L'épingle la plus récente reste enfoncée."""
    gid, _ = bande_avec_julie(client)
    recente = op("epingle", groupe=gid, enfoncee=True, quand=T0 + 3600_000, jusqu=T0 + 8 * 3600_000)
    sync(client, ops=[recente])
    r = sync(client, ops=[op("epingle", groupe=gid, enfoncee=True, quand=T0, jusqu=T0 + 4 * 3600_000),
                          op("epingle", groupe=gid, enfoncee=False, quand=T0 + 60_000)])
    p, = r["positions"]
    assert r["refus"] == [] and (p["depuis"], p["jusqu"]) == (T0 + 3600_000, T0 + 8 * 3600_000)
    # La relever après : ça marche toujours.
    p, = sync(client, ops=[op("epingle", groupe=gid, enfoncee=False, quand=T0 + 2 * 3600_000)])["positions"]
    assert p["jusqu"] == T0 + 2 * 3600_000


def test_heure_future_ramenee_a_maintenant(client):
    """Téléphone en avance : la voiture garée « dans 10 minutes » serait invisible chez les buddies, et un autre
    appareil à l'heure ne pourrait pas l'enlever."""
    import time
    bande_avec_julie(client)
    futur = int(time.time() * 1000) + 600_000
    v, = sync(client, ops=[op("voiture", garee=True, lat=44.61, lon=6.71, garee_le=futur, jusqu=futur + 3600_000)])["voitures"]
    assert v["garee_le"] <= int(time.time() * 1000)
    v, = sync(client, ops=[op("voiture", garee=False, quand=int(time.time() * 1000))])["voitures"]
    assert v["jusqu"] <= int(time.time() * 1000)


def test_valeur_refusee_par_la_base_ne_bloque_pas_la_file(client, monkeypatch):
    """Une opération que la base refuse (nombre démesuré, caractère nul : DataError sous PostgreSQL) revient dans
    `refus`, le téléphone l'oublie ; avant : erreur 500, la même file renvoyée sans fin et plus rien ne partait."""
    import buddies
    from sqlalchemy.exc import DataError

    def refusee(s, u, o):
        raise DataError("insert", {}, Exception("integer out of range"))
    monkeypatch.setitem(buddies.OPERATIONS, "position", refusee)
    gid, _ = bande_avec_julie(client)
    mauvaise = op("position", groupe=gid, lat=44.6, lon=6.7, alt=1e30, prise_le=T0 + 60_000)
    g = nouveau_groupe("Après")
    r = sync(client, ops=[mauvaise, g])
    assert [x["id"] for x in r["refus"]] == [mauvaise["id"]] and g["groupe"] in r["ids"]


def test_meme_envoi_arrive_deux_fois_en_meme_temps(client, monkeypatch):
    """Réponse trop lente, le téléphone renvoie : les deux envois créent la même ligne, le second se heurte à
    l'unicité. Rejouée, l'opération trouve la ligne : ni erreur 500 ni refus."""
    import buddies
    from sqlalchemy.exc import IntegrityError
    vraie, fois = buddies.OPERATIONS["creer_groupe"], []

    def en_double(s, u, o):
        vraie(s, u, o)
        fois.append(1)
        if len(fois) == 1:
            raise IntegrityError("insert", {}, Exception("duplicate key"))
    monkeypatch.setitem(buddies.OPERATIONS, "creer_groupe", en_double)
    g = nouveau_groupe()
    r = sync(client, ops=[g])
    assert r["refus"] == [] and g["groupe"] in r["ids"] and len(fois) == 2


def test_depense_retiree_ne_ressuscite_pas(client):
    """Suppression douce (Seb, 27/11) : une dépense retirée, puis modifiée par un téléphone resté hors ligne, ne
    revient pas ; un « J'ai payé » refusé (« Pas reçu ») puis renvoyé (réponse perdue) non plus."""
    gid, julie = bande_avec_julie(client)
    so = nouvelle_sortie(gid, participants=[julie])
    seb = sync(client, ops=[so])["moi"]
    gite = nouvelle_depense(so["sortie"], seb, [seb, julie])
    sync(client, ops=[gite])
    assert sync(client, ops=[op("retirer_depense", depense=gite["depense"])])["ids_depenses"] == []
    # Julie, hors ligne pendant ce temps, avait corrigé le montant.
    r = sync(client, sub="julie", ops=[nouvelle_depense(so["sortie"], seb, [seb, julie], montant=30000, did=gite["depense"])])
    assert [x["raison"] for x in r["refus"]] == ["Cette dépense a été retirée"] and r["ids_depenses"] == []
    # « J'ai payé » de Julie, « Pas reçu » de Seb, puis le téléphone de Julie renvoie son opération.
    paye = op("paye", depense=str(uuid.uuid4()), sortie=so["sortie"], a=seb, montant=5000, moyen="wero", jour="2026-12-13")
    assert sync(client, sub="julie", ops=[paye])["ids_depenses"] == [paye["depense"]]
    assert sync(client, ops=[op("recu", depense=paye["depense"], ok=False)])["ids_depenses"] == []
    r = sync(client, sub="julie", ops=[paye])
    assert r["refus"] == [] and r["ids_depenses"] == []
    # Retirer deux fois ne dit rien.
    assert sync(client, ops=[op("retirer_depense", depense=gite["depense"])])["refus"] == []


def test_pseudo_unique_sans_tenir_compte_des_majuscules(client):
    """Pseudo unique et obligatoire (Seb, 1/12) : « Titi » est refusé si « titi » existe ; pseudo_choisi passe à vrai."""
    # Même e-mail dans le faux Logto : le 2e compte reçoit « seb2 », pas encore choisi par lui.
    assert client.get("/moi", headers=entete(sub="seb")).json()["pseudo"] == "seb"
    julie = client.get("/moi", headers=entete(sub="julie")).json()
    assert julie["pseudo"] == "seb2" and julie["pseudo_choisi"] is False
    assert client.put("/moi", headers=entete(sub="seb"), json={"pseudo": "titi"}).json()["pseudo_choisi"] is True
    assert client.get("/pseudo-libre", params={"p": " Titi "}, headers=entete(sub="julie")).json() == {"pseudo": "Titi", "libre": False}
    assert client.get("/pseudo-libre", params={"p": "titi"}, headers=entete(sub="seb")).json()["libre"] is True  # le mien
    r = client.put("/moi", headers=entete(sub="julie"), json={"pseudo": "TITI"})
    assert r.status_code == 409 and "déjà pris" in r.json()["detail"]
    assert client.put("/moi", headers=entete(sub="julie"), json={"pseudo": "Julie"}).json()["pseudo"] == "Julie"
    # Mon pseudo avec d'autres majuscules reste à moi.
    assert client.put("/moi", headers=entete(sub="seb"), json={"pseudo": "Titi"}).status_code == 200


def test_vrai_nom_dans_les_groupes_pseudo_ailleurs(client):
    """Dans mes groupes, on me voit sous mon vrai nom (par défaut) ou mon pseudo ; hors de mes groupes, le pseudo."""
    op = nouveau_groupe()
    sync(client, ops=[op, invitation(op["groupe"])])
    client.put("/moi", headers=entete(sub="seb"), json={"pseudo": "titi", "prenom": "Sébastien", "nom": "Richard"})
    assert client.get("/invitations/CodeSecret0123456789").json()["par"] == "titi"
    sync(client, sub="julie", ops=[{"id": "j", "type": "rejoindre", "code": "CodeSecret0123456789"}])
    noms = lambda: [x["pseudo"] for x in par_nom(sync(client, sub="julie"), "Ski du dimanche")["membres"]]  # noqa: E731
    assert noms()[0] == "Sébastien Richard"
    assert client.put("/moi", headers=entete(sub="seb"), json={"nom_dans_groupes": False}).json()["nom_dans_groupes"] is False
    assert noms()[0] == "titi"


def test_numero_vu_par_les_buddies_seulement_si_choisi(client):
    """Bouton Appeler par le téléphone (Seb, 2/12) : mon numéro part vers les membres de mes groupes seulement si je
    coche « Mes buddies voient mon numéro » ; jamais hors de mes groupes."""
    op = nouveau_groupe()
    sync(client, ops=[op, invitation(op["groupe"])])
    # Oui par défaut pour un nouveau compte (Seb, 3/12) : décoché ici pour vérifier qu'il ne part pas.
    assert client.put("/moi", headers=entete(sub="seb"), json={"telephone": "06 12 34 56 78"}).json()["telephone_buddies"] is True
    client.put("/moi", headers=entete(sub="seb"), json={"telephone_buddies": False})
    sync(client, sub="julie", ops=[{"id": "j", "type": "rejoindre", "code": "CodeSecret0123456789"}])
    seb = lambda: par_nom(sync(client, sub="julie"), "Ski du dimanche")["membres"][0]  # noqa: E731
    assert "telephone" not in seb()
    assert client.put("/moi", headers=entete(sub="seb"), json={"telephone_buddies": True}).json()["telephone_buddies"] is True
    assert seb()["telephone"] == "06 12 34 56 78"
    # Hors de mes groupes (page d'invitation) : rien.
    assert "06" not in str(client.get("/invitations/CodeSecret0123456789").json())
    # Décoché : il ne part plus.
    client.put("/moi", headers=entete(sub="seb"), json={"telephone_buddies": False})
    assert "telephone" not in seb()


# ---------------------------------------------------------------- inviter un buddy qui a déjà un compte (§7.37)

def test_inviter_un_buddy_par_son_pseudo_dans_l_appli(client, monkeypatch):
    """Seb, 2/12 : inviter dans un groupe quelqu'un qui a déjà Mountain Buddies, sans lien : il est prévenu, il voit
    l'invitation dans l'appli, il rejoint ou refuse. On ne trouve que le pseudo exact."""
    import appels
    sonne = []
    monkeypatch.setattr(appels, "sonner", lambda S, qui, data, ttl="45s": sonne.append(([str(q) for q in qui], data)))
    julie = client.get("/moi", headers=entete(sub="julie")).json()
    client.put("/moi", headers=entete(sub="julie"), json={"pseudo": "JulieM"})
    trouve = lambda p, sub="seb": client.get("/buddies/pseudo", params={"p": p}, headers=entete(sub=sub))  # noqa: E731
    assert trouve(" juliem ").json()["id"] == julie["id"]
    assert trouve("julie").status_code == 404  # pas de début de pseudo : on ne parcourt pas les comptes
    assert trouve("").status_code == 404
    op = nouveau_groupe()
    inv = {**invitation(op["groupe"], code="CodeBuddy0123456789", canal="buddy", nom="JulieM"), "buddy": julie["id"]}
    seb = sync(client, ops=[op, inv])
    g = par_nom(seb, "Ski du dimanche")
    assert [(i["canal"], i["nom"], i["contact"]) for i in g["invitations"]] == [("buddy", "JulieM", "")]
    assert sonne and sonne[-1][0] == [julie["id"]] and sonne[-1][1]["texte"] == "t'invite dans le groupe"
    assert sonne[-1][1]["cle"] == f"invitation:{op['groupe']}"
    # Une 2e invitation de la même personne ne fait rien.
    sync(client, ops=[{**inv, "id": "bis", "invitation": str(uuid.uuid4()), "code": "CodeBuddyBis0123456789"}])
    assert len(par_nom(sync(client), "Ski du dimanche")["invitations"]) == 1
    # Julie la voit ; Luc, qui aurait le code, ne peut pas s'en servir.
    r = sync(client, sub="julie")
    assert [(x["nom"], x["par"]["pseudo"]) for x in r["invitations_recues"]] == [("Ski du dimanche", "seb")]
    luc = sync(client, sub="luc", ops=[{"id": "l", "type": "rejoindre", "code": "CodeBuddy0123456789"}])
    assert luc["refus"] and luc["ids"] == [] and luc["invitations_recues"] == []
    r = sync(client, sub="julie", ops=[{"id": "j", "type": "rejoindre", "code": "CodeBuddy0123456789"}])
    assert r["invitations_recues"] == [] and len(par_nom(r, "Ski du dimanche")["membres"]) == 2


def test_refuser_une_invitation_dans_l_appli(client):
    julie = client.get("/moi", headers=entete(sub="julie")).json()
    op = nouveau_groupe()
    inv = {**invitation(op["groupe"], canal="buddy"), "buddy": julie["id"]}
    sync(client, ops=[op, inv])
    r = sync(client, sub="julie", ops=[{"id": "n", "type": "refuser_invitation", "invitation": inv["invitation"]}])
    assert r["invitations_recues"] == [] and r["ids"] == []
    assert par_nom(sync(client), "Ski du dimanche")["invitations"] == []


def test_inviter_un_buddy_qui_m_a_bloque(client, monkeypatch):
    """Celui qui m'a bloqué : introuvable par pseudo, et une invitation (par ses groupes d'avant) ne lui arrive pas."""
    import appels
    sonne = []
    monkeypatch.setattr(appels, "sonner", lambda S, qui, data, ttl="45s": sonne.append(data.get("cle")))
    gid, julie = bande_avec_julie(client)
    seb = sync(client)["moi"]
    sync(client, sub="julie", ops=[{"id": "b", "type": "bloquer", "buddy": seb}])
    pseudo = client.get("/moi", headers=entete(sub="julie")).json()["pseudo"]
    assert client.get("/buddies/pseudo", params={"p": pseudo}, headers=entete(sub="seb")).status_code == 404
    op = nouveau_groupe("Autre")
    sonne.clear()
    sync(client, ops=[op, {**invitation(op["groupe"], canal="buddy"), "buddy": julie}])
    assert not any(str(c).startswith("invitation:") for c in sonne)
    assert sync(client, sub="julie")["invitations_recues"] == []


def test_ecrire_a_quelqu_un_trouve_par_son_pseudo(client):
    """Seb, 2/12 : « le gros s » est inscrit, la recherche de la messagerie doit le trouver par son pseudo, même hors
    de mes groupes ; on peut alors lui écrire à deux. Sans le bon pseudo, toujours refusé."""
    luc = client.get("/moi", headers=entete(sub="luc")).json()
    client.put("/moi", headers=entete(sub="luc"), json={"pseudo": "le gros s"})
    assert client.get("/buddies/pseudo", params={"p": "Le  Gros S"}, headers=entete(sub="seb")).json()["pseudo"] == "le gros s"
    assert sync(client, ops=[{"id": "x", "type": "duo", "buddy": luc["id"], "pseudo": "gros"}])["refus"]
    r = sync(client, ops=[{"id": "d", "type": "duo", "buddy": luc["id"], "pseudo": "le gros s"}])
    assert r["refus"] == [] and len(r["ids"]) == 1


def test_debut_du_pseudo_sans_majuscules_ni_accents(client):
    """Seb, 2/12 au soir : « Le gros » doit trouver « le gros s » et « Ben (le gros) » (le pseudo entier ne marchait
    pas pour lui). Majuscules,
    accents et espaces en trop ignorés ; moi et ceux qui m'ont bloqué, jamais ; 2 lettres au moins."""
    luc = client.get("/moi", headers=entete(sub="luc")).json()
    client.put("/moi", headers=entete(sub="luc"), json={"pseudo": "le gros s"})
    client.get("/moi", headers=entete(sub="ana"))
    client.put("/moi", headers=entete(sub="ana"), json={"pseudo": "Légère"})
    client.put("/moi", headers=entete(sub="seb"), json={"pseudo": "le gros chef"})
    cherche = lambda p, sub="seb": [x["pseudo"] for x in client.get("/buddies/pseudos", params={"p": p}, headers=entete(sub=sub)).json()["trouves"]]  # noqa: E731
    assert cherche("Le gros") == ["le gros s"]  # pas moi
    assert cherche("  LE   GROS S ") == ["le gros s"]
    assert cherche("lege") == ["Légère"]
    client.get("/moi", headers=entete(sub="ben"))
    client.put("/moi", headers=entete(sub="ben"), json={"pseudo": "Ben (le gros)"})  # le vrai cas de Seb
    assert cherche("Le gros") == ["le gros s", "Ben (le gros)"]
    assert cherche("l") == [] and cherche("zz") == []
    assert cherche("le", sub="ana") == ["le gros chef", "le gros s", "Ben (le gros)"]  # ceux qui commencent ainsi d'abord
    seb = sync(client)["moi"]
    sync(client, sub="luc", ops=[{"id": "b", "type": "bloquer", "buddy": seb}])
    assert cherche("le gros") == ["Ben (le gros)"]  # luc, qui m'a bloqué, a disparu
    assert luc["id"]


def test_numeros_coches_une_seule_fois_pour_les_comptes_d_avant(client):
    """Seb, 3/12 : la case est cochée une fois pour les comptes d'avant ; qui décoche ensuite reste décoché."""
    import serveur
    from modeles import Reglage
    client.put("/moi", headers=entete(sub="seb"), json={"telephone": "06 12 34 56 78", "telephone_buddies": False})
    with serveur.Sessions() as s:
        s.query(Reglage).filter_by(cle="numeros_coches").delete()
        s.commit()
    serveur.cocher_numeros_une_fois()
    assert client.get("/moi", headers=entete(sub="seb")).json()["telephone_buddies"] is True
    client.put("/moi", headers=entete(sub="seb"), json={"telephone_buddies": False})
    serveur.cocher_numeros_une_fois()
    assert client.get("/moi", headers=entete(sub="seb")).json()["telephone_buddies"] is False


def test_activite_d_une_sortie(client):
    """Filtre des sorties (Seb, 4/12) : l'activité se choisit à la création et se change ensuite ; inconnue = vide."""
    gid, julie = bande_avec_julie(client)
    so = {**nouvelle_sortie(gid, participants=[julie]), "activite": "ski"}
    sync(client, ops=[so])
    vue = lambda: next(x for x in sync(client)["sorties"] if x["id"] == so["sortie"])["activite"]
    assert vue() == "ski"
    assert sync(client, sub="julie", ops=[{"id": "a", "type": "activite_sortie", "sortie": so["sortie"], "activite": "vtt"}])["refus"] == []
    assert vue() == "vtt"
    sync(client, sub="julie", ops=[{"id": "b", "type": "activite_sortie", "sortie": so["sortie"], "activite": "parapente"}])
    assert vue() == ""
    assert sync(client, sub="luc", ops=[{"id": "l", "type": "activite_sortie", "sortie": so["sortie"], "activite": "ski"}])["refus"]


def test_photo_de_ma_voiture(client, monkeypatch, tmp_path):
    """Seb, 5/12 : je prends ma voiture en photo, le serveur la détoure (plaque floutée) et me la montre ;
    Valider la garde, Garder le dessin l'enlève. Pas de voiture au milieu : 422."""
    import serveur
    monkeypatch.setattr(serveur, "DOSSIER_VOITURES", str(tmp_path))
    vus = []

    async def faux_detourage(octets):
        vus.append(octets)
        if octets == b"\xff\xd8vide":
            return None
        return b"\x89PNG detouree"
    monkeypatch.setattr(serveur, "detourer_voiture", faux_detourage)
    client.get("/moi", headers=entete(sub="seb"))
    assert client.post("/moi/voiture/photo", headers=entete(sub="seb"), content=b"pas une image").status_code == 422
    assert client.post("/moi/voiture/photo", headers=entete(sub="seb"), content=b"\xff\xd8vide").status_code == 422
    r = client.post("/moi/voiture/photo", headers=entete(sub="seb"), content=b"\xff\xd8photo")
    assert r.status_code == 200 and r.content == b"\x89PNG detouree" and r.headers["content-type"] == "image/png"
    assert client.get("/moi", headers=entete(sub="seb")).json()["voiture_photo"] is None  # pas encore validée
    p = client.post("/moi/voiture/photo/valider", headers=entete(sub="seb")).json()
    assert p["voiture_photo"]
    assert client.get("/moi/voiture/photo", headers=entete(sub="seb")).content == b"\x89PNG detouree"
    assert client.post("/moi/voiture/photo/valider", headers=entete(sub="seb")).status_code == 404  # plus d'essai
    assert client.delete("/moi/voiture/photo", headers=entete(sub="seb")).json()["voiture_photo"] is None
    assert client.get("/moi/voiture/photo", headers=entete(sub="seb")).status_code == 404


def test_photo_de_ma_voiture_vue_par_mes_buddies(client, monkeypatch, tmp_path):
    """Seb, 5/12 : ma voiture garée apparaît en photo chez mes buddies (les membres de mes groupes), pas chez les autres."""
    import serveur
    monkeypatch.setattr(serveur, "DOSSIER_VOITURES", str(tmp_path))

    async def faux_detourage(octets):
        return b"\x89PNG ma voiture"
    monkeypatch.setattr(serveur, "detourer_voiture", faux_detourage)
    gid, julie = bande_avec_julie(client)
    seb = client.get("/moi", headers=entete(sub="seb")).json()["id"]
    client.post("/moi/voiture/photo", headers=entete(sub="seb"), content=b"\xff\xd8photo")
    version = client.post("/moi/voiture/photo/valider", headers=entete(sub="seb")).json()["voiture_photo"]
    sync(client, ops=[op("voiture", garee=True, lat=44.61, lon=6.71, garee_le=T0, jusqu=T0 + 3600_000)])
    w, = sync(client, sub="julie")["voitures"]
    assert w["photo"] == version
    assert client.get(f"/buddies/voitures/{seb}/photo", headers=entete(sub="julie")).content == b"\x89PNG ma voiture"
    client.get("/moi", headers=entete(sub="paul"))
    assert client.get(f"/buddies/voitures/{seb}/photo", headers=entete(sub="paul")).status_code == 404
    client.delete("/moi/voiture/photo", headers=entete(sub="seb"))
    w, = sync(client, sub="julie")["voitures"]
    assert w["photo"] is None
    assert client.get(f"/buddies/voitures/{seb}/photo", headers=entete(sub="julie")).status_code == 404


def test_epingle_partagee(client):
    """Seb, 5/12 : une épingle nommée partagée depuis Partages arrive en message chez le groupe, avec son point."""
    gid, julie = bande_avec_julie(client)
    r = sync(client, ops=[op("message", message=str(uuid.uuid4()), groupe=gid, nature="epingle", texte="Parking du Pré", lon=6.7123456, lat=44.6123456)])
    assert r["refus"] == []
    m = [x for x in sync(client, sub="julie")["messages"] if x["nature"] == "epingle"][0]
    assert (m["texte"], m["lon"], m["lat"]) == ("Parking du Pré", 6.712346, 44.612346)
    r = sync(client, ops=[op("message", message=str(uuid.uuid4()), groupe=gid, nature="epingle", texte="Sans point")])
    assert r["refus"] != [] or not [x for x in sync(client, sub="julie")["messages"] if x["texte"] == "Sans point"]


def test_note_du_parcours(client):
    """Note du parcours (Seb, 5/12) : chacun la sienne par jour, la dernière gagne, close 7 jours après la fin."""
    import buddies
    from types import SimpleNamespace
    gid, julie = bande_avec_julie(client)
    from datetime import date
    j = date.today().isoformat()  # sortie du jour : pas encore close
    so = nouvelle_sortie(gid, participants=[julie], debut=j, fin=j)
    sid = so["sortie"]
    r = sync(client, ops=[so, op("noter_parcours", sortie=sid, jour=j, note=4, avis="  Belle neige,   vent au col ")])
    assert r["refus"] == []
    seb = r["moi"]
    c = r["sorties"][0]["carnet"]
    assert c["notes"] == [{"par": c["notes"][0]["par"], "jour": j, "note": 4, "avis": "Belle neige, vent au col"}]
    assert c["notes"][0]["par"]["id"] == seb and c["notes_closes"] is False
    curseur = sync(client, sub="julie")["curseur"]
    r = sync(client, sub="julie", ops=[op("noter_parcours", sortie=sid, jour=j, note=5)], depuis=curseur)
    assert [(x["par"]["id"], x["note"]) for x in r["sorties"][0]["carnet"]["notes"]] == [(seb, 4), (julie, 5)]
    # Je change ma note : elle remplace l'ancienne.
    c = sync(client, ops=[op("noter_parcours", sortie=sid, jour=j, note=3, avis="")])["sorties"][0]["carnet"]
    assert {x["par"]["id"]: x["note"] for x in c["notes"]} == {seb: 3, julie: 5}
    # Hors limites, ou par quelqu'un hors de la sortie : refusé.
    assert sync(client, ops=[op("noter_parcours", sortie=sid, jour=j, note=6)])["refus"]
    assert sync(client, ops=[op("noter_parcours", sortie=sid, jour=j, note=True)])["refus"]
    assert sync(client, sub="luc", ops=[op("noter_parcours", sortie=sid, jour=j, note=4)])["refus"]
    # Close 7 jours après le dernier jour.
    x = SimpleNamespace(fin="2026-12-06")
    assert not buddies.note_close(x, "2026-12-13") and buddies.note_close(x, "2026-12-14")


def test_position_directe_du_service_android(client):
    """Seb, 6/12 : sur le Samsung de Benoît, écran verrouillé, la WebView dort ; le service Android envoie lui-même
    ses positions avec un jeton propre au partage, valable jusqu'à la fin de l'épingle."""
    import time
    gid, julie = bande_avec_julie(client)
    t = int(time.time() * 1000)
    sync(client, ops=[op("epingle", groupe=gid, enfoncee=True, quand=t - 60_000, jusqu=t + 3600_000)])
    jeton = client.post("/buddies/jeton-position", json={"jusqu": t + 3600_000}, headers=entete(sub="seb")).json()["jeton"]
    # Sans jeton ou avec un faux : refusé.
    assert client.post("/buddies/position-directe", json={"lat": 43.4, "lon": 5.8, "t": t}).status_code == 401
    assert client.post("/buddies/position-directe", json={"lat": 43.4, "lon": 5.8, "t": t}, headers={"X-Jeton-Position": "faux"}).status_code == 401
    r = client.post("/buddies/position-directe", json={"lat": 43.4, "lon": 5.8, "t": t, "en_voiture": True}, headers={"X-Jeton-Position": jeton})
    assert r.status_code == 200 and r.json()["posees"] == 1
    p, = sync(client, sub="julie")["positions"]
    assert (p["lat"], p["lon"], p["prise_le"]) == (43.4, 5.8, t) and "voiture" in p
    # Une position plus ancienne (renvoyée, ou passée aussi par la WebView) n'écrase rien.
    assert client.post("/buddies/position-directe", json={"lat": 1, "lon": 1, "t": t - 1000}, headers={"X-Jeton-Position": jeton}).json()["posees"] == 0
    # Un nouveau jeton remplace l'ancien.
    client.post("/buddies/jeton-position", json={"jusqu": t + 3600_000}, headers=entete(sub="seb"))
    assert client.post("/buddies/position-directe", json={"lat": 43.5, "lon": 5.9, "t": t + 1000}, headers={"X-Jeton-Position": jeton}).status_code == 401
    # Épingle relevée : la position est ignorée, personne n'est localisé sans l'avoir voulu.
    jeton = client.post("/buddies/jeton-position", json={"jusqu": t + 3600_000}, headers=entete(sub="seb")).json()["jeton"]
    sync(client, ops=[op("epingle", groupe=gid, enfoncee=False, quand=t + 2000)])
    assert client.post("/buddies/position-directe", json={"lat": 43.6, "lon": 6, "t": t + 3 * 60_000}, headers={"X-Jeton-Position": jeton}).json()["posees"] == 0
