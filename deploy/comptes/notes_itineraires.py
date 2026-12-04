"""⭐ Étoiles et avis des itinéraires (Seb, 4/12) : « Tu la referais ? », de 1 à 5, et un avis écrit facultatif.

Une note par personne et par itinéraire, qu'on peut changer. La moyenne et le nombre de notes comptent tout Mountain
Buddies (choix de Seb) ; dans la liste, seuls mes buddies (les membres de mes groupes) sont nommés. Les avis écrits se
lisent dans la fiche d'un itinéraire : mes buddies sous leur nom, les autres sous leur pseudo.
"""
from __future__ import annotations

import re
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from buddies import Refus, copains, personne
from modeles import NoteItineraire, Utilisateur, maintenant

CLE = re.compile(r"^(c2c|visugpx|geotrek|osm):[A-Za-z0-9:_.\-]{1,90}$")
MAX_CLES = 300
MAX_AVIS = 1000
AVIS_MONTRES = 30


def verifier(cle: str) -> str:
    if not CLE.match(cle or ""):
        raise Refus("Itinéraire inconnu")
    return cle


def noter(s: Session, u: Utilisateur, cle: str, note: Any, avis: Any = "") -> None:
    """Ma note (1 à 5) et mon avis ; une nouvelle note remplace l'ancienne."""
    verifier(cle)
    if not isinstance(note, int) or isinstance(note, bool) or not 1 <= note <= 5:
        raise Refus("La note va de 1 à 5 étoiles")
    texte = str(avis or "").strip()
    if len(texte) > MAX_AVIS:
        raise Refus(f"Avis trop long ({MAX_AVIS} caractères au plus)")
    x = s.get(NoteItineraire, (cle, u.id))
    if x is None:
        s.add(NoteItineraire(itineraire=cle, utilisateur_id=u.id, note=note, avis=texte))
    else:
        x.note, x.avis, x.le = note, texte, maintenant()


def notes(s: Session, u: Utilisateur, cles: list[Any]) -> dict[str, Any]:
    """Pour chaque itinéraire noté : moyenne, nombre, ma note et mon avis, les notes de mes buddies (nommés).
    Pour un seul itinéraire (sa fiche), aussi les avis écrits, du plus récent au plus ancien."""
    if not isinstance(cles, list) or len(cles) > MAX_CLES:
        raise Refus("Trop d'itinéraires")
    voulues = list({verifier(str(c)) for c in cles})
    if not voulues:
        return {}
    fiche = len(voulues) == 1
    amis = set(copains(s, u))
    out: dict[str, Any] = {}
    gens: dict[Any, Utilisateur | None] = {}

    def qui(uid):
        if uid not in gens:
            gens[uid] = s.get(Utilisateur, uid)
        return gens[uid]

    lignes = s.scalars(select(NoteItineraire).where(NoteItineraire.itineraire.in_(voulues)).order_by(NoteItineraire.le.desc()))
    for x in lignes:
        o = out.setdefault(x.itineraire, {"somme": 0, "nombre": 0, "mienne": None, "mon_avis": "", "buddies": [], "avis": []})
        o["somme"] += x.note
        o["nombre"] += 1
        if x.utilisateur_id == u.id:
            o["mienne"], o["mon_avis"] = x.note, x.avis
            continue
        p = qui(x.utilisateur_id) if x.utilisateur_id in amis or (fiche and x.avis) else None
        if p is None:
            continue
        if x.utilisateur_id in amis:
            o["buddies"].append({"nom": personne(p)["pseudo"], "note": x.note})
        if fiche and x.avis and len(o["avis"]) < AVIS_MONTRES:
            o["avis"].append({"nom": personne(p, public=x.utilisateur_id not in amis)["pseudo"], "buddy": x.utilisateur_id in amis,
                              "note": x.note, "texte": x.avis, "le": x.le.date().isoformat()})
    for o in out.values():
        o["moyenne"] = round(o.pop("somme") / o["nombre"], 1)
        o["buddies"].sort(key=lambda b: -b["note"])
        if not fiche:
            del o["avis"]
    return out


__all__ = ["noter", "notes", "Refus"]
