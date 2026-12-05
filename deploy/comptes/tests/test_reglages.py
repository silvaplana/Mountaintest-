"""⚙ Réglages pour tout le monde, choisis par le Super User (Seb, 30/11) : flèche ou joystick."""
from test_roles import rendre_super_user
from test_serveur import client, entete  # noqa: F401  (fixture partagée)


def test_facon_des_icones_lue_sans_connexion_et_choisie_par_le_super_user(client):
    assert client.get("/reglages").json().items() >= {"facon_icones": "fleche", "avis_testeurs": True}.items()
    client.get("/moi", headers=entete())
    assert client.put("/super/reglages", json={"facon_icones": "joystick"}, headers=entete()).status_code == 403
    rendre_super_user("u1")
    assert client.put("/super/reglages", json={"facon_icones": "manette"}, headers=entete()).status_code == 422
    # Les deux façons au glissé, et « chacun » : le choix du Super User s'impose, sauf s'il laisse choisir (Seb, 5/12).
    for facon in ("pastille", "rose", "chacun"):
        assert client.put("/super/reglages", json={"facon_icones": facon}, headers=entete()).json()["facon_icones"] == facon
    assert client.put("/super/reglages", json={"facon_icones": "joystick"}, headers=entete()).json()["facon_icones"] == "joystick"
    assert client.get("/reglages").json()["facon_icones"] == "joystick"
    client.put("/super/reglages", json={"facon_icones": "fleche", "avis_testeurs": True}, headers=entete())
    assert client.get("/reglages").json().items() >= {"facon_icones": "fleche", "avis_testeurs": True}.items()


def test_un_souci_un_avis_montres_jusqu_a_ce_que_le_super_user_les_cache(client):
    """« Un souci » / « Un avis » (Seb, 1/12) : visibles pendant la phase de test, une case Super User les cache."""
    assert client.get("/reglages").json()["avis_testeurs"] is True
    client.get("/moi", headers=entete())
    rendre_super_user("u1")
    assert client.put("/super/reglages", json={"avis_testeurs": False}, headers=entete()).json().items() >= {
        "facon_icones": "fleche", "avis_testeurs": False}.items()
    client.put("/super/reglages", json={"facon_icones": "joystick"}, headers=entete())
    assert client.get("/reglages").json().items() >= {"facon_icones": "joystick", "avis_testeurs": False}.items()


def test_appels_imposes_a_tout_le_monde_par_le_super_user(client):
    """Appels imposés pour les essais (Seb, 5/12) : chacun choisit, ou tout le monde par l'appli ou par le téléphone."""
    assert client.get("/reglages").json()["appels"] == "chacun"
    client.get("/moi", headers=entete())
    assert client.put("/super/reglages", json={"appels": "telephone"}, headers=entete()).status_code == 403
    rendre_super_user("u1")
    assert client.put("/super/reglages", json={"appels": "pigeon"}, headers=entete()).status_code == 422
    assert client.put("/super/reglages", json={"appels": "telephone"}, headers=entete()).json()["appels"] == "telephone"
    client.put("/super/reglages", json={"facon_icones": "joystick"}, headers=entete())
    assert client.get("/reglages").json()["appels"] == "telephone"
    client.put("/super/reglages", json={"appels": "chacun"}, headers=entete())
    assert client.get("/reglages").json()["appels"] == "chacun"


def test_modele_de_bud_choisi_par_le_super_user_pour_tout_le_monde(client):
    """Cerveau de Bud (Seb, 5/12) : Sonnet par défaut ; seul le Super User le change, et ça vaut pour tous."""
    assert client.get("/reglages").json()["bud_modele"] == "sonnet"
    client.get("/moi", headers=entete())
    assert client.put("/super/reglages", json={"bud_modele": "opus"}, headers=entete()).status_code == 403
    rendre_super_user("u1")
    assert client.put("/super/reglages", json={"bud_modele": "gpt"}, headers=entete()).status_code == 422
    assert client.put("/super/reglages", json={"bud_modele": "opus"}, headers=entete()).json()["bud_modele"] == "opus"
    client.put("/super/reglages", json={"appels": "telephone"}, headers=entete())
    assert client.get("/reglages").json().items() >= {"bud_modele": "opus", "appels": "telephone"}.items()
