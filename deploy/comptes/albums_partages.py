"""🔗 Partager l'album d'une sortie (Seb, 3/12, spec/buddies.md §7.38).

Un lien par personne et par sortie, `https://…/api/a/<code>` : la page de l'album, lisible sans compte par qui a le
lien (choix de Seb : « tous ceux qui ont le lien »), avec les photos en grand. Le même lien part dans un message
« album » de la messagerie, vers un groupe, une personne ou un pseudo : le message montre trois photos et ouvre l'album.
Un buddy de la sortie peut arrêter les liens de son album : la page et les photos ne s'ouvrent plus.
"""
from __future__ import annotations

import os
import secrets
import uuid
from datetime import date
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from buddies import Refus, fichier_photo, personne, sortie_de
from modeles import LienAlbum, Photo, Sortie, Utilisateur, maintenant

TAILLES_PUBLIQUES = ("petite", "grande")


def lien(s: Session, u: Utilisateur, sid: Any) -> str:
    """Mon lien vers l'album de cette sortie (le même tant qu'il n'est pas arrêté)."""
    so = sortie_de(s, u, sid)
    deja = s.scalar(select(LienAlbum.code).where(LienAlbum.sortie_id == so.id, LienAlbum.par == u.id, LienAlbum.arrete_le.is_(None)))
    if deja:
        return deja
    code = secrets.token_urlsafe(9)
    s.add(LienAlbum(code=code, sortie_id=so.id, par=u.id))
    s.flush()
    return code


def arreter(s: Session, u: Utilisateur, sid: Any) -> int:
    """Arrête tous les liens de l'album de cette sortie (un buddy qui la voit). Rend le nombre de liens arrêtés."""
    so = sortie_de(s, u, sid)
    n = 0
    for x in s.scalars(select(LienAlbum).where(LienAlbum.sortie_id == so.id, LienAlbum.arrete_le.is_(None))):
        x.arrete_le, n = maintenant(), n + 1
    return n


def lien_actif(s: Session, code: str) -> tuple[LienAlbum, Sortie] | None:
    x = s.get(LienAlbum, str(code)[:24])
    so = s.get(Sortie, x.sortie_id) if x and x.arrete_le is None else None
    return (x, so) if so and so.supprime_le is None else None


def photos(s: Session, so: Sortie) -> list[Photo]:
    """Les photos arrivées (pas les films), dans l'ordre de prise de vue, ⭐ d'abord."""
    l = s.scalars(select(Photo).where(Photo.sortie_id == so.id, Photo.envoyee.is_(True), Photo.video.is_(False))).all()
    return sorted(l, key=lambda p: (not p.etoile, p.prise_le))


def dates(so: Sortie) -> str:
    """Comme l'appli (Seb, 3/12) : 11/01/2026, 11-13/01/2026, 30/01-02/02/2026, 30/12/2026-02/01/2027."""
    d, f = date.fromisoformat(so.debut), date.fromisoformat(so.fin)
    if f <= d:
        return f"{d:%d/%m/%Y}"
    if d.year != f.year:
        return f"{d:%d/%m/%Y}-{f:%d/%m/%Y}"
    if d.month != f.month:
        return f"{d:%d/%m}-{f:%d/%m/%Y}"
    return f"{d:%d}-{f:%d/%m/%Y}"


def infos(s: Session, code: str) -> dict[str, Any] | None:
    """Ce que montrent la page et le message : nom, dates, qui partage, les photos."""
    a = lien_actif(s, code)
    if a is None:
        return None
    x, so = a
    par = s.get(Utilisateur, x.par)
    return {"code": x.code, "sortie": str(so.id), "nom": so.nom, "dates": dates(so), "lieu": so.lieu,
            "par": personne(par, public=True)["pseudo"] if par else "", "photos": [str(p.id) for p in photos(s, so)]}


def fichier(s: Session, code: str, pid: str, taille: str) -> str | None:
    """Le chemin d'une photo de l'album, si le lien est actif et la photo dans cet album."""
    a = lien_actif(s, code)
    if a is None or taille not in TAILLES_PUBLIQUES:
        return None
    try:
        p = s.get(Photo, uuid.UUID(pid))
    except ValueError:
        return None
    if p is None or p.sortie_id != a[1].id or p.video:
        return None
    chemin = fichier_photo(p.id, taille)
    return chemin if os.path.exists(chemin) else None


def verifier_message(s: Session, u: Utilisateur, code: str) -> str:
    """Un message « album » : le code d'un lien actif vers un album que je vois. Rend le nom de la sortie."""
    a = lien_actif(s, code)
    if a is None:
        raise Refus("Album inconnu")
    sortie_de(s, u, a[1].id)
    return a[1].nom


__all__ = ["lien", "arreter", "infos", "fichier", "verifier_message", "Refus"]
