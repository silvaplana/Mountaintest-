"""🗺 « Montrer ma carte » hors appel par REST + SSE (Seb, 29/11 : « SSE + requête à la reconnexion, ça marche très
bien »). LiveKit ne sert plus qu'aux appels.

- Celui qui montre envoie chaque morceau de son état par POST (vue, traces, trait, profil, fin), chacun avec son
  époque `s` et son numéro `n` (appel.ts). Le serveur garde le DERNIER morceau de chaque nature, en mémoire, sans base.
- Chaque morceau est poussé aussitôt, avec la donnée, à ceux qui suivent, par leur flux SSE (evenements.py).
- Celui qui suit lit l'état complet (GET) en arrivant et après chaque reconnexion du flux : un événement perdu pendant
  une coupure est rattrapé par cette lecture.
- Les repères (montrer du doigt) suivent le même chemin, dans les deux sens.

Un seul processus uvicorn (comme evenements.py) : un dictionnaire et un verrou suffisent. Les routes `def` tournent
dans des fils différents, d'où le verrou.
"""
from __future__ import annotations

import threading
import time
import uuid
from typing import Any, Callable

# Sans rien de celui qui montre depuis 60 s, sa carte est tenue pour arrêtée (téléphone éteint, appli tuée).
SILENCE_S = 60
NATURES = ("carte", "traces", "trait", "profil", "ecran", "edition")

_verrou = threading.Lock()
_cartes: dict[str, dict[str, Any]] = {}


def _neuve(par: str, pseudo: str) -> dict[str, Any]:
    # Les vieilles cartes (plus rien depuis 4 h) partent : la mémoire ne grossit pas.
    t = time.time()
    for k in [k for k, c in _cartes.items() if t - max(c["maj"], c["cree"]) > 4 * 3600]:
        _cartes.pop(k, None)
    return {"par": par, "pseudo": pseudo, "morceaux": {}, "maj": t, "cree": t, "suiveurs": set(), "doigts": {}}


def _vivante(c: dict[str, Any] | None) -> bool:
    return bool(c) and time.time() - c["maj"] < SILENCE_S


def _nature(m: dict[str, Any]) -> str:
    return next((k for k in m if k not in ("s", "n")), "?")


def deposer(carte: str, par: dict[str, Any], m: dict[str, Any], publier: Callable[[uuid.UUID, dict], None]) -> bool:
    """Un morceau de l'état de celui qui montre. Rend False s'il est plus vieux que celui gardé (jeté)."""
    k = _nature(m)
    if k not in NATURES and k != "carteFin":
        raise ValueError(k)
    with _verrou:
        c = _cartes.get(carte)
        if c is None or c["par"] != par["id"]:
            c = _cartes[carte] = _neuve(par["id"], par["pseudo"])
        c["maj"] = time.time()
        if k == "carteFin":
            _cartes.pop(carte, None)
        else:
            d = c["morceaux"].get(k)
            s, n = int(m.get("s") or 0), int(m.get("n") or 0)
            if d and (s, n) <= (int(d.get("s") or 0), int(d.get("n") or 0)):
                return False
            c["morceaux"][k] = m
        qui = list(c["suiveurs"])
    for x in qui:
        publier(uuid.UUID(x), {"type": "carte", "carte": carte, "de": {"id": par["id"], "pseudo": par["pseudo"]}, "m": m})
    return True


def lire(carte: str, moi: str) -> dict[str, Any]:
    """L'état complet, et je suis inscrit parmi ceux qui suivent (ou je le reste)."""
    with _verrou:
        c = _cartes.get(carte)
        if c is not None and c["par"] != moi:
            c["suiveurs"].add(moi)
        vivante = _vivante(c)
        return {
            "par": {"id": c["par"], "pseudo": c["pseudo"]} if c else None,
            "messages": list(c["morceaux"].values()) if vivante else [],
            "doigts": [{"de": d["de"], "doigt": d["doigt"], "dn": d["dn"]} for d in c["doigts"].values()] if c else [],
        }


def suivre(carte: str, moi: str, par: dict[str, Any]) -> None:
    """J'entre (avant même que celui qui montre ait envoyé quoi que ce soit) : je recevrai ses morceaux."""
    with _verrou:
        c = _cartes.get(carte)
        if c is None:
            c = _cartes[carte] = _neuve(par["id"], par["pseudo"])
            c["maj"] = 0  # rien reçu de lui encore
        if c["par"] != moi:
            c["suiveurs"].add(moi)


def quitter(carte: str, moi: str) -> None:
    with _verrou:
        c = _cartes.get(carte)
        if c is not None:
            c["suiveurs"].discard(moi)
            c["doigts"].pop(moi, None)


def doigt(carte: str, de: dict[str, Any], pos: list[float] | None, dn: int, publier: Callable[[uuid.UUID, dict], None]) -> None:
    """📍 Mon repère (null : enlevé), poussé à celui qui montre et à ceux qui suivent, sauf moi."""
    with _verrou:
        c = _cartes.get(carte)
        if c is None:
            return
        d = c["doigts"].get(de["id"])
        if d and dn <= d["dn"]:
            return
        c["doigts"][de["id"]] = {"de": de, "doigt": pos, "dn": dn}
        qui = [x for x in {c["par"], *c["suiveurs"]} if x != de["id"]]
    for x in qui:
        publier(uuid.UUID(x), {"type": "doigt", "carte": carte, "de": de, "doigt": pos, "dn": dn})


def _vider() -> None:
    """Pour les tests."""
    with _verrou:
        _cartes.clear()
