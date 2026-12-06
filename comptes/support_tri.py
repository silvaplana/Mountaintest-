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
import urllib.error
import urllib.request
import uuid
from datetime import timedelta
from typing import Any, Callable

from sqlalchemy import func, select
from sqlalchemy.orm import Session

import buddies
from modeles import FichierBuddy, Groupe, Membre, MessageBuddy, NoteSupport, Reglage, TicketSupport, Utilisateur, maintenant

log = logging.getLogger("support_tri")
RELAIS = os.environ.get("RELAIS_INTERNE", "http://mb-ia:8080")
MAX_PAR_JOUR = 20  # analyses par personne et par jour : au-delà, Bud ne répond plus (Seb répond lui-même)
MAX_IMAGE = 4_000_000
NATURES = {"bug": "bug", "evolution": "évolution"}
ETATS = {"en_cours": "En cours", "corrige": "Corrigé", "a_tester": "À essayer", "besoin_de_seb": "Besoin de toi"}
MAX_REVEILS_PAR_JOUR = 10  # nouveaux bugs qui réveillent Claude chaque jour ; les autres attendent le passage du soir
_reveils = {"jour": "", "n": 0}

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
    return analyse  # politesse : rien, sauf si la personne interpelle Bud (« tu me lis ? »)


def enregistrer(s: Session, mid: uuid.UUID, r: dict[str, Any]) -> tuple[MessageBuddy | None, set[uuid.UUID], tuple[int, str, str] | None]:
    """Range l'analyse et écrit la réponse de Bud ; rend son message, ceux qu'il faut secouer, et le sujet s'il est
    nouveau (un bug nouveau réveille Claude)."""
    m = s.get(MessageBuddy, mid)
    if m is None or m.supprime or s.get(TicketSupport, mid) is not None:
        return None, set(), None
    nature = r.get("nature") if r.get("nature") in ("bug", "evolution", "question", "hors_sujet", "politesse") else "politesse"
    nom = " ".join(str(r.get("nom") or "").split())[:60] or "Sans nom"
    numero, deja, precision = None, False, False
    if nature in NATURES:
        connu = s.scalar(select(TicketSupport).where(TicketSupport.numero == r.get("numero_connu")).order_by(TicketSupport.cree_le).limit(1)) \
            if isinstance(r.get("numero_connu"), int) else None
        if connu is not None:
            numero, nature, nom, deja = connu.numero, connu.nature, connu.nom, True
            # Une précision de quelqu'un qui a déjà signalé ce sujet, ici même : Claude est réveillé de nouveau.
            precision = s.scalar(select(func.count()).select_from(TicketSupport)
                                 .where(TicketSupport.numero == numero, TicketSupport.groupe_id == m.groupe_id)) > 0
        else:
            numero = (s.scalar(select(func.max(TicketSupport.numero))) or 0) + 1
    ticket = TicketSupport(message_id=mid, groupe_id=m.groupe_id, numero=numero, nature=nature, nom=nom if numero else "")
    s.add(ticket)
    texte = phrase(nature, numero, nom, deja, str(r.get("analyse") or ""))
    reponse = None
    if texte:
        reponse = MessageBuddy(id=uuid.uuid4(), groupe_id=m.groupe_id, par=m.par, nature="texte", texte=texte[:2000], bud=True, repond_a=m.id)
        s.add(reponse)
    s.commit()
    return reponse, set(s.scalars(select(Membre.utilisateur_id).where(Membre.groupe_id == m.groupe_id))), (numero, nature, nom) if numero and (precision or not deja) else None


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
            _, qui, nouveau = enregistrer(s, mid, r)
        if qui:
            secouer(qui)
        if nouveau is not None and nouveau[1] == "bug":
            reveiller(nouveau[0], nouveau[2], mid)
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


def reveil() -> tuple[str, str] | None:
    """L'adresse et le jeton de la tâche Claude à réveiller : deux lignes du fichier `reveil-claude` que Seb pose
    dans le dossier des données (jamais dans le dépôt). Pas de fichier : pas de réveil, le passage du soir suffit."""
    try:
        with open(os.path.join(os.environ.get("COMPTES_DOSSIER", "/data"), "reveil-claude"), encoding="utf-8") as f:
            lignes = [x.strip() for x in f.read().splitlines() if x.strip()]
    except OSError:
        return None
    return (lignes[0], lignes[1]) if len(lignes) >= 2 and lignes[0].startswith("https://api.anthropic.com/") else None


def reveiller(numero: int, nom: str, mid: uuid.UUID, envoyer: Callable[[str, str, str], None] | None = None) -> bool:
    """Un NOUVEAU bug, ou une précision de la même personne sur son bug, réveille la tâche Claude qui le reproduit et le corrige (Seb, 5/12 : « on peut essayer »).
    On n'envoie que le numéro et l'identifiant du message : le texte de la personne, lui, se lit par /retours, comme
    une donnée. Plafond par jour, pour ne pas vider l'abonnement."""
    r = reveil()
    if r is None:
        print(f"Réveil de Claude : pas de fichier reveil-claude lisible (bug n° {numero})", flush=True)
        return False
    jour = time.strftime("%Y-%m-%d")
    with _verrou:
        if _reveils["jour"] != jour:
            _reveils.update(jour=jour, n=0)
        if _reveils["n"] >= MAX_REVEILS_PAR_JOUR:
            return False
        _reveils["n"] += 1
    texte = f"Bug n° {numero} dans « Support Seb » : nouveau, ou précisé par la personne (message {mid}). Lis-le par /api/retours, puis suis ta consigne."
    try:
        (envoyer or _envoyer_reveil)(r[0], r[1], texte)
        return True
    except Exception as e:  # noqa: BLE001
        log.warning("Réveil de Claude impossible (n° %s) : %s", numero, e)
        return False


def _envoyer_reveil(url: str, jeton: str, texte: str) -> None:
    req = urllib.request.Request(url, data=json.dumps({"text": texte}).encode(), method="POST",
                                 headers={"Authorization": f"Bearer {jeton}", "anthropic-version": "2023-06-01", "Content-Type": "application/json",
                                          "User-Agent": "mountain-buddies-support/1"})
    try:
        with urllib.request.urlopen(req, timeout=30) as rep:
            print(f"Réveil de Claude : {rep.status} {rep.read()[:300].decode(errors='replace')}", flush=True)
    except urllib.error.HTTPError as e:  # le corps dit pourquoi (jamais le jeton)
        raise RuntimeError(f"{e.code} {e.read()[:300].decode(errors='replace')}") from None


def noter(s: Session, numero: int, etat: str, texte: str, pr: str = "", pour_la_personne: str = "") -> set[uuid.UUID] | None:
    """Claude rend compte d'un sujet numéroté : une note technique que seul le Super User lit et, s'il y a lieu, un
    mot de Bud à chaque personne qui l'a signalé (« n° 12 réparé… »). Rend ceux qu'il faut secouer ; None si inconnu."""
    tickets = s.scalars(select(TicketSupport).where(TicketSupport.numero == numero).order_by(TicketSupport.cree_le)).all()
    if not tickets:
        return None
    s.add(NoteSupport(numero=numero, etat=etat, texte=texte, pr=pr))
    qui: set[uuid.UUID] = set()
    for t in tickets if pour_la_personne else []:
        m = s.get(MessageBuddy, t.message_id)
        if m is None or m.supprime:
            continue
        s.add(MessageBuddy(id=uuid.uuid4(), groupe_id=t.groupe_id, par=m.par, nature="texte", bud=True, repond_a=m.id,
                           texte=f"{NATURES.get(t.nature, 'sujet').capitalize()} n° {numero}, « {t.nom} » : {pour_la_personne}"[:2000]))
    s.commit()
    for g in {t.groupe_id for t in tickets}:
        qui |= set(s.scalars(select(Membre.utilisateur_id).where(Membre.groupe_id == g)))
    return qui


def a_traiter(s: Session) -> str:
    """Pour Claude (passage horaire, §7.44) : les sujets numérotés, leur dernière note et les messages qui en parlent.
    Un bug sans note, ou précisé depuis sa dernière note, attend d'être traité."""
    lignes = []
    tickets = s.scalars(select(TicketSupport).where(TicketSupport.numero.is_not(None)).order_by(TicketSupport.numero, TicketSupport.cree_le)).all()
    for numero in sorted({t.numero for t in tickets}):
        les = [t for t in tickets if t.numero == numero]
        note = s.scalar(select(NoteSupport).where(NoteSupport.numero == numero).order_by(NoteSupport.cree_le.desc()).limit(1))
        dernier = max(t.cree_le for t in les)
        if note is None:
            etat = "À TRAITER (aucune note)" if les[0].nature == "bug" else "aucune note"
        elif dernier > note.cree_le and note.etat != "corrige":
            etat = f"À REVOIR (précisé depuis la note « {note.etat} » du {note.cree_le:%Y-%m-%d %H:%M} UTC)"
        else:
            etat = f"{note.etat} ({note.cree_le:%Y-%m-%d %H:%M} UTC)"
        lignes.append(f"{les[0].nature} n° {numero} « {les[0].nom} » · {etat} · messages : {', '.join(str(t.message_id) for t in les)}")
    return "\n".join(lignes) or "(aucun sujet)"


def sujets(s: Session, groupe: uuid.UUID) -> list[dict[str, Any]]:
    """Pour le Super User qui ouvre une discussion de support : ses messages numérotés, avec les notes techniques."""
    tickets = s.scalars(select(TicketSupport).where(TicketSupport.groupe_id == groupe, TicketSupport.numero.is_not(None))).all()
    notes: dict[int, list[dict[str, Any]]] = {}
    for n in s.scalars(select(NoteSupport).where(NoteSupport.numero.in_({t.numero for t in tickets})).order_by(NoteSupport.cree_le)):
        notes.setdefault(n.numero, []).append({"etat": n.etat, "texte": n.texte, "pr": n.pr, "cree_le": n.cree_le.isoformat()})
    return [{"message": str(t.message_id), "numero": t.numero, "nature": t.nature, "nom": t.nom, "notes": notes.get(t.numero, [])} for t in tickets]
