"""💥 Rapports de plantage (Seb, 3/12) : déposés par le téléphone, Super User prévenu, lus par lui et par Claude."""
from test_roles import rendre_super_user
from test_serveur import client, entete  # noqa: F401  (fixture partagée)
import serveur  # noqa: E402


def test_deposer_prevenir_puis_lire(client, tmp_path, monkeypatch):
    monkeypatch.setattr(serveur, "DOSSIER_CRASHS", str(tmp_path / "crashs"))
    monkeypatch.setattr(serveur, "_crash_prevenu", {})
    sonneries = []
    monkeypatch.setattr(serveur.appels, "sonner", lambda _S, qui, data, ttl="": sonneries.append((qui, data)))
    client.get("/moi", headers=entete(sub="su"))
    rendre_super_user("su")
    r = client.post("/crashs", headers=entete(), json={"texte": "java.lang.IllegalStateException: boum\n\tat X.y(X.java:3)",
                                                       "resume": "IllegalStateException: boum"})
    assert r.json() == {"ok": True}, r.text
    # Le Super User est prévenu, une fois par heure au plus.
    assert len(sonneries) == 1 and sonneries[0][1]["type"] == "crash" and "boum" in sonneries[0][1]["texte"]
    client.post("/crashs", headers=entete(), json={"texte": "encore", "resume": "encore"})
    assert len(sonneries) == 1
    # Le Super User les voit ; les autres non.
    assert client.get("/super/crashs", headers=entete()).status_code == 403
    l = client.get("/super/crashs", headers=entete(sub="su")).json()["crashs"]
    assert len(l) == 2
    (c,) = [x for x in l if "boum" in x["tete"]]  # même seconde : l'ordre des deux n'est pas sûr
    assert "X.java:3" in client.get(f"/super/crashs/{c['nom']}", headers=entete(sub="su")).text
    assert client.get("/super/crashs/..%2Fjournaux-jeton", headers=entete(sub="su")).status_code == 404
    # Une ligne « crash » dans le journal du Super User.
    j = client.get("/super/utilisateurs", headers=entete(sub="su")).json()["journal"]
    assert any(x["quoi"] == "crash" for x in j)
    # Claude, avec le jeton des journaux.
    assert client.get("/crashs").status_code == 404
    assert "boum" in client.get("/crashs", headers={"X-Journal-Jeton": serveur.jeton_journaux()}).text
