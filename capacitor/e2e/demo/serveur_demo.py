"""Serveur des comptes pour le film de démo : SQLite locale, faux Logto, comptes fictifs Tom et Léa.

Jamais la prod : la base est un fichier neuf dans <dossier>, les jetons sont signés par une clé générée ici.
Usage (depuis la racine du dépôt) :
    python capacitor/e2e/demo/serveur_demo.py <dossier> [port]
Écrit <dossier>/demo.json (adresse, jetons, profils, ids du groupe et de la sortie) puis sert jusqu'à l'arrêt.
Même faux Logto que les tests (deploy/comptes/tests/test_serveur.py).
"""
import json
import os
import sys
import threading
import time
import urllib.request
import uuid
from pathlib import Path

import jwt
from cryptography.hazmat.primitives.asymmetric import ec

DOSSIER = Path(sys.argv[1] if len(sys.argv) > 1 else "film/demo").resolve()
PORT = int(sys.argv[2]) if len(sys.argv) > 2 else 8001
DOSSIER.mkdir(parents=True, exist_ok=True)
BASE = DOSSIER / "demo.db"
if BASE.exists():
    BASE.unlink()

LOGTO = "https://auth.demo.test"
# Date de la sortie (acte 3 : le jour même, pour que l'album soit ouvert).
SORTIE = os.environ.get("FILM_SORTIE", "2026-12-12")
os.environ["DB_URL"] = f"sqlite+pysqlite:///{BASE}"
os.environ["LOGTO_ENDPOINT"] = LOGTO
os.environ["COMPTES_DOSSIER"] = str(DOSSIER)
for k in ("LOGTO_M2M_ID", "LOGTO_M2M_SECRET", "FIREBASE_CLE", "SMTP_HOST"):
    os.environ.pop(k, None)
sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "deploy" / "comptes"))

from sqlalchemy import create_engine  # noqa: E402

import serveur  # noqa: E402
import uvicorn  # noqa: E402

CLE = ec.generate_private_key(ec.SECP384R1())


class FauxJwks:
    def get_signing_key_from_jwt(self, _jeton):
        return type("K", (), {"key": CLE.public_key()})()


serveur.moteur = create_engine(os.environ["DB_URL"], connect_args={"check_same_thread": False})
serveur.Sessions = serveur.sessionmaker(serveur.moteur, expire_on_commit=False)
serveur._jwks = FauxJwks()
serveur.logto_utilisateur = lambda sub: {"primaryEmail": f"{sub}@demo.test", "name": sub.capitalize()}

ADRESSE = f"http://localhost:{PORT}"


def jeton(sub):
    t = int(time.time())
    return jwt.encode({"sub": sub, "aud": serveur.API, "iss": f"{LOGTO}/oidc", "iat": t, "exp": t + 7 * 86400}, CLE, algorithm="ES384")


def appel(methode, chemin, sub, corps=None):
    r = urllib.request.Request(ADRESSE + chemin, method=methode, data=json.dumps(corps).encode() if corps is not None else None,
                               headers={"Authorization": f"Bearer {jeton(sub)}", "Content-Type": "application/json"})
    with urllib.request.urlopen(r, timeout=20) as rep:
        return json.loads(rep.read() or b"null")


def sync(sub, ops=()):
    return appel("POST", "/buddies/sync", sub, {"ops": list(ops), "depuis": None})


def op(type_, **k):
    return {"id": str(uuid.uuid4()), "type": type_, **k}


def remplir():
    profils = {}
    for sub, pseudo, voiture in (("tom", "Tom", {"voiture_forme": "break", "voiture_couleur": "bleu"}),
                                 ("lea", "Léa", {"voiture_forme": "citadine", "voiture_couleur": "rouge"})):
        appel("GET", "/moi", sub)
        profils[sub] = appel("PUT", "/moi", sub, {"pseudo": pseudo, **voiture})
    gid, sid, code = str(uuid.uuid4()), str(uuid.uuid4()), "DemoFilmColClaire2026"
    sync("tom", [op("creer_groupe", groupe=gid, nom="Ski de rando"),
                 op("inviter", groupe=gid, invitation=str(uuid.uuid4()), code=code, canal="lien", nom="Léa")])
    lea = sync("lea", [op("rejoindre", code=code)])["moi"]
    tom = sync("tom", [op("creer_sortie", groupe=gid, sortie=sid, nom="Col Claire", debut=SORTIE, fin=SORTIE,
                          lieu="Villar-d'Arêne", participants=[lea])])["moi"]
    return {"adresse": ADRESSE, "groupe": gid, "sortie": sid,
            "comptes": {sub: {"jeton": jeton(sub), "id": (tom if sub == "tom" else lea), "profil": profils[sub]} for sub in profils}}


def main():
    config = uvicorn.Config(serveur.app, host="127.0.0.1", port=PORT, log_level="warning")
    srv = uvicorn.Server(config)
    t = threading.Thread(target=srv.run, daemon=True)
    t.start()
    for _ in range(100):
        try:
            urllib.request.urlopen(ADRESSE + "/", timeout=1)
            break
        except Exception:
            time.sleep(0.2)
    d = remplir()
    (DOSSIER / "demo.json").write_text(json.dumps(d, ensure_ascii=False, indent=1))
    print(f"serveur de démo prêt : {ADRESSE}, {DOSSIER / 'demo.json'}", flush=True)
    t.join()


if __name__ == "__main__":
    main()
