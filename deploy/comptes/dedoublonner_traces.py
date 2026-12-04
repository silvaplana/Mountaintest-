"""Enlever les traces partagées en double dans une sortie ou un groupe (Seb, 3/12 : « aiguille lauze » deux fois
dans Ristolas). Même auteur, même endroit, même trace (buddies.meme_trace) : on garde la plus ancienne.

    docker exec mb-api python dedoublonner_traces.py              # montre ce qui serait enlevé, ne touche à rien
    docker exec mb-api python dedoublonner_traces.py --supprimer  # enlève les doubles

Les téléphones les retirent d'eux-mêmes à la synchro suivante. Rien d'autre ne pointe vers une trace partagée.
"""
from __future__ import annotations

import json
import sys

from sqlalchemy import select
from sqlalchemy.orm import Session

from buddies import meme_trace, toucher
from modeles import Base, Groupe, Sortie, TracePartagee, Utilisateur


def doubles(s: Session) -> list[TracePartagee]:
    """Les copies en trop, la plus ancienne de chaque série étant gardée."""
    gardees: dict[tuple, list[TracePartagee]] = {}
    trop = []
    for t in s.scalars(select(TracePartagee).order_by(TracePartagee.cree_le)):
        l = gardees.setdefault((t.par, t.sortie_id, t.groupe_id), [])
        if any(meme_trace(t.nom, json.loads(t.ligne), x.nom, json.loads(x.ligne)) for x in l):
            trop.append(t)
        else:
            l.append(t)
    return trop


def main(args: list[str]) -> int:
    import serveur
    Base.metadata.create_all(serveur.moteur)
    supprimer = "--supprimer" in args
    with serveur.Sessions() as s:
        trop = doubles(s)
        for t in trop:
            par = s.get(Utilisateur, t.par)
            print(f"{'Enlevée' if supprimer else 'En double'} : « {t.nom} » par {par.pseudo if par else t.par} ({t.cree_le:%d/%m/%Y %H:%M})")
            if supprimer:
                toucher(s.get(Sortie, t.sortie_id) if t.sortie_id else s.get(Groupe, t.groupe_id))
                s.delete(t)
        s.commit()
        print(f"{len(trop)} trace(s) en double{' enlevée(s)' if supprimer and trop else ''}."
              + ("" if supprimer or not trop else " Relance avec --supprimer pour les enlever."))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
