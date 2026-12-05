"""
🐻 Première analyse des messages de « Support Seb » (Seb, 5/12, spec/buddies.md §7.43).

Quand quelqu'un écrit dans sa discussion de support, le serveur fait lire le message (et sa capture) par le relais IA
(deploy/ia/relais.py, qui garde la clé). L'analyse dit si c'est un bug, une évolution, une question ou rien de tout
ça, donne un petit nom, et Bud répond dans la discussion : enregistré ou non, sous quel numéro et quel nom, avec une
première analyse. Le soir, Claude reprend les numéros (GET /retours).

Pas de secret partagé avec le relais : le serveur lui donne un jeton à usage unique, le relais vient chercher le
contenu avec (GET /support/tri), et rend l'analyse dans sa réponse. Sans jeton valable, le relais n'a rien à lire.
"""
from __future__ import annotations

import base64
import json
import logging
import os
import secrets
import threading
import time
import urllib.request
import uuid
from datetime import timedelta
from typing import Any, Callable

from sqlalchemy import func, select
from sqlalchemy.orm import Session

import buddies
from modeles import FichierBuddy, Groupe, Membre, MessageBuddy, Reglage, TicketSupport, Utilisateur, maintenant

log = logging.getLogger("support_tri")
RELAIS = os.environ.get("RELAIS_INTERNE", "http://mb-ia:8080")
MAX_PAR_JOUR = 20  # analyses par personne et par jour : au-delà, Bud ne répond plus (Seb répond lui-même)
MAX_IMAGE = 4_000_000
NATURES = {"bug": "bug", "evolution": "évolution"}

_jetons: dict[str, tuple[uuid.UUID, float]] = {}
_verrou = threading.Lock()
_un_a_la_fois = threading.Lock()  # deux analyses ne prennent pas le même numéro


def actif(s: Session) -> bool:
    r = s.get(Reglage, "support_bud")
    return r is None or r.valeur != "0"


def a_analyser(s: Session, mids: list[uuid.UUID]) -> list[uuid.UUID]:
    """Parmi ces messages, ceux qu'une personne vient d'écrire dans SA discussion de support, prêts à être lus
    (un fichier joint doit être arrivé : sinon l'analyse part à la fin de son envoi)."""
    if not mids or not actif(s):
        return []
    prets = []
    for m in s.scalars(select(MessageBuddy).where(MessageBuddy.id.in_(mids))):
        g = s.get(Groupe, m.groupe_id) if m.groupe_id else None
        if g is None or g.nature != "support" or m.par != g.cree_par or m.bud or m.supprime or m.nature not in ("texte", "fichier"):
            continue
        if s.get(TicketSupport, m.id) is not None:
            continue
        f = s.get(FichierBuddy, m.fichier_id) if m.fichier_id else None
        if m.nature == "fichier" and not (f and f.envoye):
            continue
        debut = maintenant() - timedelta(days=1)
        if s.scalar(select(func.count()).select_from(TicketSupport).where(TicketSupport.groupe_id == g.id, TicketSupport.cree_le >= debut)) >= MAX_PAR_JOUR:
            continue
        prets.append(m.id)
    return prets


def contenu(s: Session, jeton: str) -> dict[str, Any] | None:
    """Ce que le relais vient lire avec son jeton : le message, sa capture, les derniers échanges et les numéros connus."""
    with _verrou:
        mid, fin = _jetons.get(jeton, (None, 0.0))
    m = s.get(MessageBuddy, mid) if mid and fin > time.time() else None
    if m is None:
        return None
    u = s.get(Utilisateur, m.par)
    image = None
    f = s.get(FichierBuddy, m.fichier_id) if m.fichier_id else None
    chemin = os.path.join(buddies.DOSSIER_FICHIERS, str(f.id)) if f else ""
    if f and (f.mime or "").startswith("image/") and os.path.exists(chemin) and os.path.getsize(chemin) <= MAX_IMAGE:
        with open(chemin, "rb") as o:
            image = {"mime": f.mime, "donnees": base64.b64encode(o.read()).decode()}
    avant = s.scalars(select(MessageBuddy).where(MessageBuddy.groupe_id == m.groupe_id, MessageBuddy.id != m.id, MessageBuddy.supprime.is_(False),
                                                 MessageBuddy.cree_le >= maintenant() - timedelta(hours=2), MessageBuddy.cree_le <= m.cree_le)
                      .order_by(MessageBuddy.cree_le.desc()).limit(6)).all()
    connus: dict[int, dict] = {}
    for t in s.scalars(select(TicketSupport).where(TicketSupport.numero.is_not(None)).order_by(TicketSupport.cree_le.desc()).limit(200)):
        connus.setdefault(t.numero, {"numero": t.numero, "nature": t.nature, "nom": t.nom})
    g = s.get(Groupe, m.groupe_id)
    return {"prenom": (u.prenom or u.pseudo or "") if u else "", "texte": m.texte or "", "image": image, "appareil": g.nom if g else "",
            "avant": [{"qui": "Bud" if x.bud else "Seb" if x.par != m.par else "la personne", "texte": (x.texte or f"[{x.nature}]")[:500]} for x in reversed(avant)],
            "connus": list(connus.values())[:60]}


def phrase(nature: str, numero: int | None, nom: str, deja: bool, analyse: str) -> str:
    """Ce que Bud répond (Seb, 5/12) : enregistré ou non, sous quel numéro et quel nom, puis la première analyse."""
    analyse = " ".join((analyse or "").split())[:500]
    if nature in NATURES and numero:
        tete = (f"C'est déjà connu : {NATURES[nature]} n° {numero}, « {nom} ». J'ajoute ta remarque." if deja
                else f"C'est enregistré : {NATURES[nature]} n° {numero}, « {nom} ».")
        return f"{tete} {analyse} On s'en occupe et on te tient au courant ici.".replace("  ", " ")
    if nature == "question":
        return f"{analyse} Je passe ta question à Seb, il te répond ici.".strip()
    if nature == "hors_sujet":
        return f"Je n'ai rien enregistré : {analyse or 'ça ne concerne pas l’appli.'} Si je me trompe, redis-le autrement, Seb lit aussi cette discussion."
    return ""


def enregistrer(s: Session, mid: uuid.UUID, r: dict[str, Any]) -> tuple[MessageBuddy | None, set[uuid.UUID]]:
    """Range l'analyse et écrit la réponse de Bud ; rend son message et ceux qu'il faut secouer."""
    m = s.get(MessageBuddy, mid)
    if m is None or m.supprime or s.get(TicketSupport, mid) is not None:
        return None, set()
    nature = r.get("nature") if r.get("nature") in ("bug", "evolution", "question", "hors_sujet", "politesse") else "politesse"
    nom = " ".join(str(r.get("nom") or "").split())[:60] or "Sans nom"
    numero, deja = None, False
    if nature in NATURES:
        connu = s.scalar(select(TicketSupport).where(TicketSupport.numero == r.get("numero_connu")).order_by(TicketSupport.cree_le).limit(1)) \
            if isinstance(r.get("numero_connu"), int) else None
        if connu is not None:
            numero, nature, nom, deja = connu.numero, connu.nature, connu.nom, True
        else:
            numero = (s.scalar(select(func.max(TicketSupport.numero))) or 0) + 1
    s.add(TicketSupport(message_id=mid, groupe_id=m.groupe_id, numero=numero, nature=nature, nom=nom if numero else ""))
    texte = phrase(nature, numero, nom, deja, str(r.get("analyse") or ""))
    reponse = None
    if texte:
        reponse = MessageBuddy(id=uuid.uuid4(), groupe_id=m.groupe_id, par=m.par, nature="texte", texte=texte[:2000], bud=True, repond_a=m.id)
        s.add(reponse)
    s.commit()
    return reponse, set(s.scalars(select(Membre.utilisateur_id).where(Membre.groupe_id == m.groupe_id)))


def traiter(sessions: Callable[[], Session], mid: uuid.UUID, secouer: Callable[[set[uuid.UUID]], None],
            demander: Callable[[str], dict[str, Any]] | None = None) -> None:
    """Un jeton, la demande au relais, puis la réponse de Bud. Un échec ne dérange personne (le message reste,
    Seb le lit)."""
    jeton = secrets.token_urlsafe(24)
    with _verrou:
        for k in [k for k, (_, fin) in _jetons.items() if fin < time.time()]:
            del _jetons[k]
        _jetons[jeton] = (mid, time.time() + 120)
    try:
        r = (demander or demander_au_relais)(jeton)
        with _un_a_la_fois, sessions() as s:
            _, qui = enregistrer(s, mid, r)
        if qui:
            secouer(qui)
    except Exception as e:  # noqa: BLE001
        log.warning("Analyse du support impossible (%s) : %s", mid, e)
    finally:
        with _verrou:
            _jetons.pop(jeton, None)


def lancer(sessions: Callable[[], Session], mid: uuid.UUID, secouer: Callable[[set[uuid.UUID]], None]) -> None:
    """En arrière-plan, pour ne pas faire attendre l'envoi du message."""
    threading.Thread(target=traiter, args=(sessions, mid, secouer), daemon=True).start()


def demander_au_relais(jeton: str) -> dict[str, Any]:
    req = urllib.request.Request(f"{RELAIS}/support-tri", data=json.dumps({"jeton": jeton}).encode(), method="POST",
                                 headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=90) as rep:
        return json.loads(rep.read())
