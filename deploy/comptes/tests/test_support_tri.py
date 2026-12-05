"""🐻 Première analyse des messages de « Support Seb » : Bud répond (spec/buddies.md §7.43)."""
import uuid

import pytest

from test_buddies import nouveau_message, sync  # noqa: F401
from test_roles import rendre_super_user
from test_serveur import client, entete  # noqa: F401  (fixture partagée)


@pytest.fixture
def relais(monkeypatch):
    """Faux relais : rend l'analyse posée dans `relais["r"]`, et l'attend (les fils d'arrière-plan sont joints)."""
    import support_tri
    etat = {"r": {"nature": "bug", "numero_connu": None, "nom": "Carte blanche", "analyse": "La carte reste blanche chez toi."},
            "jetons": []}

    def demander(jeton):
        etat["jetons"].append(jeton)
        if isinstance(etat["r"], Exception):
            raise etat["r"]
        return etat["r"]
    monkeypatch.setattr(support_tri, "lancer", lambda se, mid, sec: support_tri.traiter(se, mid, sec, demander))
    return etat


def support_de(client, sub="julie"):
    import buddies
    sync(client, sub="seb")
    rendre_super_user("seb")
    r = sync(client, sub=sub, ops=[{"id": str(uuid.uuid4()), "type": "support", "infos": "Pixel 7"}])
    return str(uuid.uuid5(buddies.ESPACE_DUO, f"support:{r['moi']}"))


def ecrire(client, relais, gid, texte, sub="julie", **autres):
    op = nouveau_message(groupe=gid, texte=texte, **autres)
    assert sync(client, sub=sub, ops=[op])["refus"] == []
    return op["message"]


def de_bud(client, gid, sub="julie"):
    return [m for m in sync(client, sub=sub)["messages"] if m.get("bud") and m.get("groupe") == gid]


def test_bud_enregistre_un_bug_et_donne_son_numero(client, relais):
    gid = support_de(client)
    mid = ecrire(client, relais, gid, "La carte reste blanche")
    (b,) = de_bud(client, gid)
    assert b["texte"] == "C'est enregistré : bug n° 1, « Carte blanche ». La carte reste blanche chez toi. On s'en occupe et on te tient au courant ici."
    assert b["repond_a"] == mid
    assert len(de_bud(client, gid, sub="seb")) == 1  # le Super User la voit aussi


def test_meme_sujet_meme_numero_et_numeros_communs_a_tous(client, relais):
    gj = support_de(client)
    ecrire(client, relais, gj, "La carte reste blanche")
    gp = support_de(client, sub="paul")
    relais["r"] = {"nature": "bug", "numero_connu": 1, "nom": "Carte vide", "analyse": "Même souci que chez un autre."}
    ecrire(client, relais, gp, "Carte toute blanche", sub="paul")
    assert de_bud(client, gp, sub="paul")[0]["texte"].startswith("C'est déjà connu : bug n° 1, « Carte blanche ». J'ajoute ta remarque.")
    relais["r"] = {"nature": "evolution", "numero_connu": 99, "nom": "Bouton plus gros", "analyse": "Tu voudrais un bouton plus gros."}
    ecrire(client, relais, gp, "Le bouton est trop petit", sub="paul")
    assert "évolution n° 2, « Bouton plus gros »" in de_bud(client, gp, sub="paul")[1]["texte"]  # numéro inconnu = nouveau sujet


def test_hors_sujet_question_politesse(client, relais):
    gid = support_de(client)
    relais["r"] = {"nature": "hors_sujet", "numero_connu": None, "nom": "", "analyse": "ça parle de foot."}
    ecrire(client, relais, gid, "Allez l'OM")
    assert de_bud(client, gid)[0]["texte"].startswith("Je n'ai rien enregistré : ça parle de foot.")
    relais["r"] = {"nature": "question", "numero_connu": None, "nom": "", "analyse": ""}
    ecrire(client, relais, gid, "Comment on trace ?")
    assert de_bud(client, gid)[1]["texte"] == "Je passe ta question à Seb, il te répond ici."
    relais["r"] = {"nature": "politesse", "numero_connu": None, "nom": "", "analyse": ""}
    ecrire(client, relais, gid, "Merci !")
    assert len(de_bud(client, gid)) == 2  # pas de réponse à un merci
    assert len(relais["jetons"]) == 3


def test_pas_d_analyse_hors_du_support_ni_pour_seb_ni_reglage_coupe(client, relais):
    gid = support_de(client)
    ecrire(client, relais, gid, "Je regarde", sub="seb")  # la réponse de Seb à Julie
    assert relais["jetons"] == []
    assert client.get("/reglages").json()["support_bud"] is True
    assert client.put("/super/reglages", json={"support_bud": False}, headers=entete(sub="seb")).status_code == 200
    assert client.get("/reglages").json()["support_bud"] is False
    ecrire(client, relais, gid, "La carte reste blanche")
    assert relais["jetons"] == [] and de_bud(client, gid) == []


def test_relais_en_panne_ne_casse_rien(client, relais):
    gid = support_de(client)
    relais["r"] = RuntimeError("relais muet")
    ecrire(client, relais, gid, "La carte reste blanche")
    assert de_bud(client, gid) == [] and len(relais["jetons"]) == 1


def test_le_contenu_ne_se_lit_qu_avec_le_jeton(client, relais, monkeypatch):
    import support_tri
    gid = support_de(client)
    assert client.get("/support/tri").status_code == 404
    assert client.get("/support/tri?jeton=faux").status_code == 404
    vu = {}

    def demander(jeton):
        vu["c"] = client.get(f"/support/tri?jeton={jeton}").json()
        vu["jeton"] = jeton
        return relais["r"]
    monkeypatch.setattr(support_tri, "lancer", lambda se, mid, sec: support_tri.traiter(se, mid, sec, demander))
    sync(client, sub="julie", ops=[nouveau_message(groupe=gid, texte="La carte reste blanche")])
    assert vu["c"]["texte"] == "La carte reste blanche" and vu["c"]["image"] is None and vu["c"]["connus"] == []
    assert client.get(f"/support/tri?jeton={vu['jeton']}").status_code == 404  # usage unique


def test_la_capture_attend_la_fin_de_son_envoi(client, relais, tmp_path, monkeypatch):
    import buddies
    monkeypatch.setattr(buddies, "DOSSIER_FICHIERS", str(tmp_path))
    gid = support_de(client)
    fid = str(uuid.uuid4())
    ecrire(client, relais, gid, "", nature="fichier", fichier={"id": fid, "nom": "capture.jpg", "mime": "image/jpeg", "taille": 3})
    assert relais["jetons"] == []
    assert client.put(f"/buddies/fichiers/{fid}", content=b"abc", headers=entete(sub="julie")).status_code in (200, 204)
    assert len(relais["jetons"]) == 1 and len(de_bud(client, gid)) == 1
