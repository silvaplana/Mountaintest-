"""⚙ Réglages pour tout le monde, choisis par le Super User (Seb, 30/11) : flèche ou joystick."""
from test_roles import rendre_super_user
from test_serveur import client, entete  # noqa: F401  (fixture partagée)


def test_facon_des_icones_lue_sans_connexion_et_choisie_par_le_super_user(client):
    assert client.get("/reglages").json() == {"facon_icones": "fleche"}
    client.get("/moi", headers=entete())
    assert client.put("/super/reglages", json={"facon_icones": "joystick"}, headers=entete()).status_code == 403
    rendre_super_user("u1")
    assert client.put("/super/reglages", json={"facon_icones": "manette"}, headers=entete()).status_code == 422
    assert client.put("/super/reglages", json={"facon_icones": "joystick"}, headers=entete()).json() == {"facon_icones": "joystick"}
    assert client.get("/reglages").json() == {"facon_icones": "joystick"}
    client.put("/super/reglages", json={"facon_icones": "fleche"}, headers=entete())
    assert client.get("/reglages").json() == {"facon_icones": "fleche"}
