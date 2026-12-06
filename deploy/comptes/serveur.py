"""
Serveur des comptes Mountain Buddies (tourne sur le VPS, voir deploy/comptes/README.md).

Qui fait quoi :
- Logto (https://auth.silvaplana.cloud) gère la connexion : code par e-mail, Google, Apple. Il délivre
  aux applis un jeton d'accès (JWT signé) pour l'API https://silvaplana.cloud/mountaintest-api.
- Ce serveur vérifie ce jeton (signature, émetteur, destinataire, expiration) puis gère les données :
  profils, et ensuite groupes d'amis et invitations (tables déjà créées pour structurer la suite).

Hors ligne : l'appli ne dépend jamais de ce serveur pour s'ouvrir ; elle garde son profil sur le
téléphone et rejoue ici ce qu'elle a fait sans réseau (identifiants UUID choisis par le téléphone).

Routes (préfixe /api, ou l ancien /mountaintest-api, retiré par le gateway Caddy) :
  GET  /         état du serveur
  GET  /config   adresse de Logto et identifiants des applis (lu au moment de se connecter)
  GET  /moi      mon profil (créé à la première visite, e-mail repris de Logto)
  PUT  /moi      changer mon pseudo (unique, 409 s'il est pris) / ma photo
  GET  /pseudo-libre?p=…  ce pseudo est-il libre ?
  GET  /buddies/pseudo?p=…  inviter un buddy : la personne qui a exactement ce pseudo (404 sinon)
  GET  /buddies/pseudos?p=…  inviter un buddy, lui écrire : les pseudos qui commencent ainsi (8 au plus)
  POST /buddies/sync          Buddies : envoyer ce que le téléphone a fait, recevoir les nouveautés (buddies.py)
  POST /buddies/ecrit         « écrit… » dans une conversation (gardé 12 s en mémoire)
  POST /ouverture            l'appli vient d'être ouverte (jours et ouvertures, plateforme, version)
  GET  /telecharger           compte un téléchargement puis renvoie vers l'APK (page publique)
  GET  /super/utilisateurs    Super User : téléchargements, comptes et leur usage
  POST /super/message         ✉ Super User : écrire à une personne ou à tout le monde (discussion « Mountain Buddies »)
  POST /crashs                💥 un rapport de plantage du téléphone ; GET /super/crashs[/{nom}] : Super User
  GET  /actus                 📰 le texte d'accueil et les actus en cours (sans connexion)
  GET  /super/actus           Super User : toutes les actus ; POST : publier ; DELETE /super/actus/{id} : retirer
  GET  /invitations/{code}    aperçu d'une invitation pour la page du lien (sans connexion)
  PUT  /notes/{itineraire}   ⭐ ma note (1 à 5) et mon avis d'un itinéraire ; POST /notes {cles} : notes et avis (notes_itineraires.py)
  POST/DELETE /buddies/sorties/{id}/lien-album   🔗 mon lien vers l'album d'une sortie ; l'arrêter (albums_partages.py)
  GET  /a/{code}  /a/{code}/infos  /a/{code}/photos/{photo}/{taille}   la page publique de l'album, sans connexion
  GET  /i?c=CODE              le lien d'invitation : aperçu pour WhatsApp, puis la page principale
  PUT  /buddies/photos/{id}/{petite|grande}   envoyer le JPEG d'une photo de l'album (annoncée par la synchro)
  GET  /buddies/photos/{id}/{petite|grande}   la lire (participants de la sortie)
  PUT  /buddies/photos/{id}/video             le film d'un survol 3D (MP4 ou WebM) ; GET : le lire
  PUT  /buddies/fichiers/{id} envoyer le fichier joint à un message (annoncé par la synchro) ; GET : le lire
  POST /appareils             📞 le jeton Firebase de ce téléphone (pour sonner)
  POST /appels                📞 appeler un groupe ou une sortie (ou rejoindre l'appel en cours) (appels.py)
  POST /appels/{id}/rejoindre décrocher ; POST /appels/{id}/presence  entrer / raccrocher
  POST /appels/{id}/carte       🗺 je montre ma carte pendant l'appel (notification)
  POST /cartes/{message}       🗺 salle muette d'un message « carte » (Suis ma carte dans la messagerie)
"""
from __future__ import annotations

import asyncio
import base64
import hmac
import json
import os
import re
import secrets
import sys
import threading
import time
import uuid
import urllib.parse
import urllib.request
from html import escape
from urllib.parse import quote
from contextlib import asynccontextmanager
from datetime import date, datetime, timedelta, timezone
from typing import Any

import jwt
from fastapi import Depends, FastAPI, Header, HTTPException, Request, Response
from fastapi.responses import FileResponse, HTMLResponse, PlainTextResponse, RedirectResponse, StreamingResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from sqlalchemy import create_engine, func, inspect, select, text, update
from sqlalchemy.orm import Session, sessionmaker

import appels
import buddies
from evenements import Evenements
import albums_partages
import notes_itineraires
import support_tri
import cartes_montrees
import droits
import mails
from modeles import Actu, Base, Groupe, Reglage, Journal, MaTrace, Membre, Telechargement, Usage, Utilisateur, maintenant
# Adresse publique de Logto (émetteur des jetons) et adresse interne (réseau Docker « web »).
LOGTO = os.environ.get("LOGTO_ENDPOINT", "https://auth.silvaplana.cloud").rstrip("/")
LOGTO_INTERNE = os.environ.get("LOGTO_INTERNE", LOGTO).rstrip("/")
API = os.environ.get("API_RESSOURCE", "https://silvaplana.cloud/mountaintest-api")
DB_URL = os.environ.get("DB_URL", "postgresql+psycopg://mb:mb@localhost:5432/mountain")
DOSSIER = os.environ.get("COMPTES_DOSSIER", "/data")
# Application « machine » de Logto (créée par l'installeur) : lit l'e-mail des utilisateurs.
M2M_ID = os.environ.get("LOGTO_M2M_ID", "")
M2M_SECRET = os.environ.get("LOGTO_M2M_SECRET", "")

moteur = create_engine(DB_URL, pool_pre_ping=True, pool_size=5)
Sessions = sessionmaker(moteur, expire_on_commit=False)


def db():
    with Sessions() as s:
        yield s


@asynccontextmanager
async def cycle(_app: FastAPI):
    Base.metadata.create_all(moteur)  # crée les tables manquantes (pas encore de migrations)
    ajouter_colonnes()
    roles_de_groupe()
    cocher_numeros_une_fois()
    flux.demarrer(asyncio.get_running_loop())
    yield


# Colonnes ajoutées après la création des tables sur le VPS (create_all n'ajoute pas de colonne).
COLONNES_AJOUTEES = [
    ("sorties", "activite", "VARCHAR(10) NOT NULL DEFAULT ''"),
    ("groupes", "nature", "VARCHAR(10) NOT NULL DEFAULT 'bande'"),
    ("groupes", "photo", "TEXT"),
    ("invitations", "canal", "VARCHAR(10) NOT NULL DEFAULT 'lien'"),
    ("invitations", "nom", "VARCHAR(80) NOT NULL DEFAULT ''"),
    ("invitations", "contact", "VARCHAR(320) NOT NULL DEFAULT ''"),
    ("invitations", "acceptee_par", "UUID REFERENCES utilisateurs(id)"),
    ("invitations", "sortie_id", "UUID REFERENCES sorties(id) ON DELETE CASCADE"),
    ("invitations", "mail", "VARCHAR(10)"),
    ("invitations", "approbation", "BOOLEAN NOT NULL DEFAULT FALSE"),
    ("invitations", "invite_id", "UUID REFERENCES utilisateurs(id) ON DELETE CASCADE"),
    ("messages_buddies", "bud", "BOOLEAN NOT NULL DEFAULT FALSE"),
    ("messages_buddies", "repond_a", "UUID"),
    ("messages_buddies", "edite_le", "TIMESTAMP WITH TIME ZONE"),
    ("messages_buddies", "supprime", "BOOLEAN NOT NULL DEFAULT FALSE"),
    ("messages_buddies", "fichier_id", "UUID"),
    ("messages_buddies", "sondage", "TEXT"),
    ("messages_buddies", "transfere", "BOOLEAN NOT NULL DEFAULT FALSE"),
    ("messages_buddies", "planning_id", "UUID"),
    ("photos", "video", "BOOLEAN NOT NULL DEFAULT FALSE"),
    ("photos", "par_heure", "BOOLEAN NOT NULL DEFAULT FALSE"),
    ("photos", "trace_id", "UUID"),
    ("sorties", "supprime_le", "TIMESTAMP WITH TIME ZONE"),
    ("groupes", "supprime_le", "TIMESTAMP WITH TIME ZONE"),
    ("depenses", "remb", "VARCHAR(10)"),
    ("depenses", "moyen", "VARCHAR(10)"),
    ("depenses", "supprime_le", "TIMESTAMP WITH TIME ZONE"),
    ("utilisateurs", "super_user", "BOOLEAN NOT NULL DEFAULT FALSE"),
    ("utilisateurs", "scan25", "BOOLEAN NOT NULL DEFAULT FALSE"),
    ("utilisateurs", "prenom", "VARCHAR(100) NOT NULL DEFAULT ''"),
    ("utilisateurs", "nom", "VARCHAR(100) NOT NULL DEFAULT ''"),
    ("utilisateurs", "telephone", "VARCHAR(50)"),
    ("utilisateurs", "iban", "VARCHAR(34)"),
    ("utilisateurs", "wero", "BOOLEAN NOT NULL DEFAULT FALSE"),
    ("utilisateurs", "wero_numero", "VARCHAR(100)"),
    ("groupes", "organisation_id", "UUID REFERENCES organisations(id) ON DELETE SET NULL"),
    ("depenses", "count_id", "UUID REFERENCES buddy_counts(id) ON DELETE CASCADE"),
    ("utilisateurs", "telephone_octets", "BIGINT"),
    ("utilisateurs", "telephone_le", "TIMESTAMP WITH TIME ZONE"),
    ("utilisateurs", "supprime_le", "TIMESTAMP WITH TIME ZONE"),
    ("utilisateurs", "plateforme", "VARCHAR(10)"),
    ("utilisateurs", "version", "VARCHAR(20)"),
    ("utilisateurs", "voiture_modele", "VARCHAR(60)"),
    ("utilisateurs", "voiture_forme", "VARCHAR(12)"),
    ("utilisateurs", "voiture_couleur", "VARCHAR(10)"),
    ("utilisateurs", "voiture_energie", "VARCHAR(12)"),
    ("utilisateurs", "voiture_conso", "DOUBLE PRECISION"),
    ("utilisateurs", "voiture_usure", "INTEGER NOT NULL DEFAULT 0"),
    ("utilisateurs", "voiture_photo", "BIGINT"),
    ("utilisateurs", "pseudo_choisi", "BOOLEAN NOT NULL DEFAULT FALSE"),
    ("utilisateurs", "nom_dans_groupes", "BOOLEAN NOT NULL DEFAULT TRUE"),
    ("utilisateurs", "telephone_buddies", "BOOLEAN NOT NULL DEFAULT FALSE"),
    ("positions", "en_voiture", "BOOLEAN NOT NULL DEFAULT FALSE"),
    ("positions_groupes", "en_voiture", "BOOLEAN NOT NULL DEFAULT FALSE"),
    ("voitures", "groupe_id", "UUID REFERENCES groupes(id) ON DELETE CASCADE"),
    ("voitures", "sortie_id", "UUID REFERENCES sorties(id) ON DELETE CASCADE"),
    ("voitures", "texte", "VARCHAR(80)"),
    ("utilisateurs", "jeton_position", "VARCHAR(64)"),
    ("utilisateurs", "jeton_position_jusqu", "BIGINT"),
]


def roles_de_groupe():
    """Rôle admin_principal dans les Groupes (spec/buddies.md §7.17, 26 novembre) : on élargit la colonne et sa
    contrainte (Postgres), puis chaque Groupe qui n'en a pas reçoit le sien : son créateur s'il en est encore
    admin, sinon l'admin le plus ancien, sinon le membre le plus ancien."""
    with moteur.begin() as c:
        if "membres" not in inspect(c).get_table_names():
            return
        if c.dialect.name == "postgresql":
            role = next(x for x in inspect(c).get_columns("membres") if x["name"] == "role")
            if getattr(role["type"], "length", 16) < 16:
                c.execute(text("ALTER TABLE membres DROP CONSTRAINT IF EXISTS membres_role"))
                c.execute(text("ALTER TABLE membres ALTER COLUMN role TYPE VARCHAR(16)"))
                c.execute(text("ALTER TABLE membres ADD CONSTRAINT membres_role "
                               "CHECK (role in ('admin_principal', 'admin', 'membre'))"))
    with Sessions() as s:
        avec = select(Membre.groupe_id).where(Membre.role == "admin_principal")
        for g in s.scalars(select(Groupe).where(Groupe.nature != "duo", Groupe.id.not_in(avec))).all():
            ms = s.scalars(select(Membre).where(Membre.groupe_id == g.id).order_by(Membre.rejoint_le)).all()
            createur = [m for m in ms if m.utilisateur_id == g.cree_par and m.role == "admin"]
            admins = [m for m in ms if m.role == "admin"]
            choix = (createur or admins or ms or [None])[0]
            if choix is not None:
                choix.role = "admin_principal"
        s.commit()


def cocher_numeros_une_fois():
    """Seb, 3/12 : « Mes buddies voient mon numéro » coché pour tous les comptes d'avant (cochée par défaut depuis).
    Une seule fois (réglage témoin `numeros_coches`) : qui décoche ensuite reste décoché."""
    with Sessions() as s:
        if s.get(Reglage, "numeros_coches"):
            return
        n = s.execute(update(Utilisateur).where(Utilisateur.telephone_buddies.is_(False)).values(telephone_buddies=True)).rowcount
        # Les buddies reçoivent les numéros à leur prochaine synchro (groupes touchés).
        s.execute(update(Groupe).values(modifie_le=maintenant()))
        s.add(Reglage(cle="numeros_coches", valeur=maintenant().isoformat()))
        s.commit()
        print(f"Numéros visibles des buddies : {n} comptes cochés", flush=True)


def ajouter_colonnes():
    with moteur.begin() as c:
        tables = set(inspect(c).get_table_names())
        for table, colonne, sql in COLONNES_AJOUTEES:
            if table in tables and colonne not in {x["name"] for x in inspect(c).get_columns(table)}:
                c.execute(text(f"ALTER TABLE {table} ADD COLUMN {colonne} {sql}"))
        # Buddy counts de groupe (§7.20) : une dépense n'a plus forcément de sortie (Postgres sur le VPS).
        if c.dialect.name == "postgresql" and "depenses" in tables and next(
                x for x in inspect(c).get_columns("depenses") if x["name"] == "sortie_id")["nullable"] is False:
            c.execute(text("ALTER TABLE depenses ALTER COLUMN sortie_id DROP NOT NULL"))


app = FastAPI(title="Mountain Buddies, comptes", lifespan=cycle, docs_url=None, redoc_url=None)
# Version web du proto (silvaplana.cloud/mountaintest/) et WebView Capacitor (https://localhost).
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["Authorization", "Content-Type"])

# ---------------------------------------------------------------- jetons Logto

_jwks = jwt.PyJWKClient(f"{LOGTO_INTERNE}/oidc/jwks", cache_keys=True, lifespan=3600)


def verifier(jeton: str) -> dict[str, Any]:
    """Jeton d'accès Logto → ses informations (sub = identifiant Logto). Lève HTTPException 401 sinon."""
    try:
        cle = _jwks.get_signing_key_from_jwt(jeton)
        return jwt.decode(jeton, cle.key, algorithms=["ES384", "ES256", "RS256"], audience=API,
                          issuer=f"{LOGTO}/oidc", options={"require": ["exp", "sub", "iss", "aud"]}, leeway=30)
    except jwt.PyJWTError as e:
        raise HTTPException(401, f"Jeton refusé : {e}") from e


def jeton_requis(authorization: str = Header("")) -> dict[str, Any]:
    if not authorization.lower().startswith("bearer "):
        raise HTTPException(401, "Connexion requise")
    return verifier(authorization[7:].strip())


_m2m = {"jeton": "", "expire": 0.0}
_m2m_verrou = threading.Lock()


def logto_utilisateur(sub: str) -> dict[str, Any]:
    """Fiche Logto d'un utilisateur (e-mail, nom, photo) via l'API de gestion ; {} si indisponible."""
    if not (M2M_ID and M2M_SECRET):
        return {}
    try:
        with _m2m_verrou:
            if time.time() > _m2m["expire"] - 60:
                corps = urllib.parse.urlencode({"grant_type": "client_credentials", "scope": "all",
                                                "resource": "https://default.logto.app/api"}).encode()
                req = urllib.request.Request(f"{LOGTO_INTERNE}/oidc/token", corps)
                req.add_header("Authorization", "Basic " + base64.b64encode(f"{M2M_ID}:{M2M_SECRET}".encode()).decode())
                with urllib.request.urlopen(req, timeout=10) as r:
                    d = json.load(r)
                _m2m.update(jeton=d["access_token"], expire=time.time() + int(d.get("expires_in", 3600)))
            jeton = _m2m["jeton"]
        req = urllib.request.Request(f"{LOGTO_INTERNE}/api/users/{urllib.parse.quote(sub)}")
        req.add_header("Authorization", f"Bearer {jeton}")
        with urllib.request.urlopen(req, timeout=10) as r:
            return json.load(r)
    except Exception as e:  # le profil reste utilisable sans e-mail, on réessaiera à la visite suivante
        print("Logto indisponible :", e, flush=True)
        return {}


# ---------------------------------------------------------------- routes

def iso(d: datetime | None) -> str | None:
    return d.astimezone(timezone.utc).isoformat() if d else None


def profil(u: Utilisateur) -> dict[str, Any]:
    """Mon profil (à moi seul : l'IBAN ne part jamais chez les autres, le téléphone seulement si je coche
    « Mes buddies voient mon numéro »)."""
    return {"id": str(u.id), "email": u.email, "pseudo": u.pseudo, "photo": u.photo, "cree_le": iso(u.cree_le),
            "pseudo_choisi": u.pseudo_choisi, "nom_dans_groupes": u.nom_dans_groupes,
            "prenom": u.prenom, "nom": u.nom, "telephone": u.telephone, "telephone_buddies": u.telephone_buddies, "iban": u.iban,
            "wero": u.wero, "wero_numero": u.wero_numero, "super_user": u.super_user,
            "voiture_modele": u.voiture_modele, "voiture_forme": u.voiture_forme, "voiture_couleur": u.voiture_couleur,
            "voiture_energie": u.voiture_energie, "voiture_conso": u.voiture_conso, "voiture_usure": u.voiture_usure or 0,
            "voiture_photo": u.voiture_photo}


def normaliser_iban(iban: str | None) -> str | None:
    """Sans espaces, en majuscules, clé de contrôle vérifiée (ISO 13616) : la même règle qu'AppBase."""
    texte = "".join((iban or "").split()).upper()
    if not texte:
        return None
    if not (15 <= len(texte) <= 34 and texte[:2].isalpha() and texte[2:4].isdigit() and texte.isalnum()):
        raise HTTPException(422, "Cet IBAN n'a pas la bonne forme (ex. FR76 3000 6000 0112 3456 7890 189).")
    if int("".join(str(int(c, 36)) for c in texte[4:] + texte[:4])) % 97 != 1:
        raise HTTPException(422, "Cet IBAN est incorrect : un caractère est sans doute mal recopié.")
    return texte


@app.get("/")
def etat(s: Session = Depends(db)):
    n = s.scalar(select(func.count()).select_from(Utilisateur))
    return {"ok": True, "logto": LOGTO, "utilisateurs": n, "m2m": bool(M2M_ID)}


@app.get("/config")
def config():
    """Ce qu'il faut à l'appli pour ouvrir la page de connexion Logto (écrit par configurer-logto.py)."""
    try:
        with open(os.path.join(DOSSIER, "logto.json"), encoding="utf-8") as f:
            apps = json.load(f)
    except OSError:
        apps = {}
    return {"logto": LOGTO, "ressource": API, "applis": apps.get("applis", {}), "fournisseurs": apps.get("fournisseurs", [])}


def propre_pseudo(p: str) -> str:
    return re.sub(r"\s+", " ", p).strip()


def pseudo_pris(s: Session, p: str, u: Utilisateur | None) -> bool:
    """Pseudo unique (Seb, 1/12) sans tenir compte des majuscules : « Titi » est pris si « titi » existe.
    Les comptes supprimés (« Ancien buddy ») ne comptent pas."""
    q = select(Utilisateur.id).where(func.lower(Utilisateur.pseudo) == propre_pseudo(p).lower(), Utilisateur.supprime_le.is_(None))
    if u is not None and u.id is not None:
        q = q.where(Utilisateur.id != u.id)
    return s.scalar(q.limit(1)) is not None


def pseudo_libre(s: Session, p: str, u: Utilisateur) -> str:
    """Pseudo de départ d'un nouveau compte (repris de Google ou de l'e-mail) : on ajoute un numéro s'il est pris.
    La personne le confirme ou le change à l'ouverture de l'appli (pseudo_choisi reste faux)."""
    base, n = propre_pseudo(p) or "buddy", 1
    while pseudo_pris(s, base if n == 1 else f"{base}{n}", u):
        n += 1
    return base if n == 1 else f"{base}{n}"


def utilisateur(s: Session, j: dict[str, Any]) -> Utilisateur:
    """Le compte de l'appelant, créé à sa première visite (e-mail et nom repris de Logto)."""
    u = s.scalar(select(Utilisateur).where(Utilisateur.logto_id == j["sub"]))
    nouveau = u is None
    if nouveau:
        u = Utilisateur(logto_id=j["sub"])
        s.add(u)
    if not u.email:
        fiche = logto_utilisateur(j["sub"])
        u.email = (fiche.get("primaryEmail") or "").lower() or None
        if not u.pseudo:
            u.pseudo = pseudo_libre(s, (fiche.get("name") or fiche.get("username") or (u.email or "").split("@")[0] or "buddy")[:36], u)
        if u.photo is None:  # la photo Google par défaut ; retirée par la personne (""), elle ne revient pas
            u.photo = fiche.get("avatar")
    u.vu_le = maintenant()
    if nouveau:
        s.flush()
        buddies.noter(s, u, "inscription")
    s.commit()
    return u


def moi_requis(j: dict = Depends(jeton_requis), s: Session = Depends(db)) -> Utilisateur:
    return utilisateur(s, j)


@app.get("/moi")
def moi(u: Utilisateur = Depends(moi_requis)):
    return profil(u)


# ---------------------------------------------------------------- 💾 place prise (calque Hors ligne, Seb 26/11)

def _taille(chemin: str) -> int:
    try:
        return os.path.getsize(chemin)
    except OSError:
        return 0


def place_serveur(s: Session) -> dict[uuid.UUID, dict[str, int]]:
    """Octets pris sur le serveur par chacun : photos et films de l'album, fichiers joints aux messages,
    et ses données dans la base (traces partagées, messages), comptées à la longueur du texte."""
    place: dict[uuid.UUID, dict[str, int]] = {}
    def de(qui):
        return place.setdefault(qui, {"photos": 0, "fichiers": 0, "donnees": 0})
    for pid, par, video in s.execute(select(buddies.Photo.id, buddies.Photo.par, buddies.Photo.video)):
        de(par)["photos"] += sum(_taille(buddies.fichier_photo(pid, t)) for t in (("petite", "grande", "video") if video else ("petite", "grande")))
    for fid, par in s.execute(select(buddies.FichierBuddy.id, buddies.FichierBuddy.par).where(buddies.FichierBuddy.envoye)):
        de(par)["fichiers"] += _taille(os.path.join(buddies.DOSSIER_FICHIERS, str(fid)))
    for par, n in s.execute(select(buddies.TracePartagee.par, func.sum(func.length(buddies.TracePartagee.ligne))).group_by(buddies.TracePartagee.par)):
        de(par)["donnees"] += int(n or 0)
    for par, n in s.execute(select(buddies.MessageBuddy.par, func.sum(func.length(buddies.MessageBuddy.texte))).group_by(buddies.MessageBuddy.par)):
        de(par)["donnees"] += int(n or 0)
    return place


class PlaceTelephone(BaseModel):
    octets: int = Field(ge=0, le=10**13)


@app.put("/stockage/telephone")
def noter_place_telephone(p: PlaceTelephone, u: Utilisateur = Depends(moi_requis), s: Session = Depends(db)):
    """Le téléphone dit la place que prend l'appli chez lui (le Super User la voit pour tout le monde)."""
    u = s.merge(u)
    u.telephone_octets = p.octets
    u.telephone_le = maintenant()
    s.commit()
    return {"ok": True}


@app.get("/stockage")
def stockage(u: Utilisateur = Depends(moi_requis), s: Session = Depends(db)):
    """Ma place sur le serveur par nature ; le Super User a en plus celle de chacun (serveur et téléphone)."""
    place = place_serveur(s)
    vide = {"photos": 0, "fichiers": 0, "donnees": 0}
    r: dict[str, Any] = {"moi": place.get(u.id, vide)}
    if droits.est_super_user(u):
        r["tous"] = sorted(({"pseudo": x.pseudo or (x.email or "").split("@")[0], **place.get(x.id, vide),
                             "telephone": x.telephone_octets, "telephone_le": x.telephone_le.isoformat() if x.telephone_le else None}
                            for x in s.scalars(select(Utilisateur))),
                           key=lambda d: -(d["photos"] + d["fichiers"] + d["donnees"] + (d["telephone"] or 0)))
    return r


# ---------------------------------------------------------------- 💾 Mes traces sauvegardées (Seb, 27/11)

class MesTraces(BaseModel):
    traces: list[dict[str, Any]] = Field(default_factory=list, max_length=5000)
    supprimees: list[int] = Field(default_factory=list, max_length=5000)


@app.put("/mes-traces")
def sauver_mes_traces(m: MesTraces, u: Utilisateur = Depends(moi_requis), s: Session = Depends(db)):
    """Le téléphone envoie ses traces (ajoutées ou remplacées) et celles qu'il a effacées. Une trace absente
    n'est jamais effacée : un téléphone vide (appli réinstallée) ne vide pas la sauvegarde."""
    for t in m.traces:
        tid, donnees = t.get("id"), json.dumps(t, ensure_ascii=False, separators=(",", ":"))
        if not isinstance(tid, int) or len(donnees) > 2_000_000:
            raise HTTPException(422, "Trace illisible.")
        x = s.get(MaTrace, (u.id, tid))
        if x is None:
            s.add(MaTrace(utilisateur_id=u.id, id_tel=tid, donnees=donnees))
        elif x.supprime_le is None and x.donnees != donnees:
            x.donnees, x.modifie_le = donnees, maintenant()
    for tid in m.supprimees:
        x = s.get(MaTrace, (u.id, tid))
        if x is not None and x.supprime_le is None:
            x.supprime_le = maintenant()
    s.commit()
    return {"ok": True}


@app.get("/mes-traces")
def lire_mes_traces(u: Utilisateur = Depends(moi_requis), s: Session = Depends(db)):
    """Mes traces gardées sur le serveur (sauf les effacées), pour les remettre sur un téléphone neuf."""
    return {"traces": [json.loads(x.donnees) for x in s.scalars(
        select(MaTrace).where(MaTrace.utilisateur_id == u.id, MaTrace.supprime_le.is_(None)).order_by(MaTrace.id_tel.desc()))]}


class Changement(BaseModel):
    pseudo: str | None = Field(None, max_length=40)
    nom_dans_groupes: bool | None = None
    photo: str | None = Field(None, max_length=300_000)  # petite image en data: URL (JPEG ~ 256 px)
    prenom: str | None = Field(None, max_length=100)
    nom: str | None = Field(None, max_length=100)
    telephone: str | None = Field(None, max_length=50)  # texte libre, vide = effacé
    telephone_buddies: bool | None = None
    iban: str | None = Field(None, max_length=60)  # vide = effacé
    wero: bool | None = None
    wero_numero: str | None = Field(None, max_length=100)  # vide = le portable du profil
    # 🚗 Ma voiture : vide = effacé (on revient à la voiture rouge d'avant).
    voiture_modele: str | None = Field(None, max_length=60)
    voiture_forme: str | None = Field(None, pattern=f"^({'|'.join(buddies.FORMES_VOITURE)})?$")
    voiture_couleur: str | None = Field(None, pattern=f"^({'|'.join(buddies.COULEURS_VOITURE)})?$")
    # Frais aux 100 km (Seb, 5/12) : énergie vide et conso 0 = effacées ; usure en pourcentage du prix.
    voiture_energie: str | None = Field(None, pattern="^(essence|diesel|electrique|hybride|gpl)?$")
    voiture_conso: float | None = Field(None, ge=0, le=100)
    voiture_usure: int | None = Field(None, ge=0, le=200)


@app.get("/pseudo-libre")
def pseudo_est_libre(p: str = "", u: Utilisateur = Depends(moi_requis), s: Session = Depends(db)):
    """Pendant qu'on tape son pseudo : « Ce pseudo est à toi » ou « déjà pris » (Seb, 1/12). PUT /moi revérifie."""
    q = propre_pseudo(p)[:40]
    return {"pseudo": q, "libre": bool(q) and not pseudo_pris(s, q, u)}


@app.get("/buddies/pseudo")
def chercher_pseudo(p: str = "", u: Utilisateur = Depends(moi_requis), s: Session = Depends(db)):
    """Inviter un buddy par son pseudo (Seb, 2/12, §7.37) : le pseudo exact seulement, 404 sinon."""
    x = buddies.chercher_pseudo(s, u, p)
    if x is None:
        raise HTTPException(404, "Personne avec ce pseudo")
    return x


@app.get("/buddies/pseudos")
def chercher_pseudos(p: str = "", u: Utilisateur = Depends(moi_requis), s: Session = Depends(db)):
    """Inviter un buddy, lui écrire (§7.37) : ceux dont le pseudo commence par ce qui est tapé, 8 au plus."""
    return {"trouves": buddies.chercher_pseudos(s, u, p)}


@app.put("/moi")
def changer_moi(ch: Changement, j: dict = Depends(jeton_requis), s: Session = Depends(db)):
    u = utilisateur(s, j)
    if ch.pseudo is not None:
        p = propre_pseudo(ch.pseudo)
        if not p:
            raise HTTPException(422, "Le pseudo ne peut pas être vide")
        if pseudo_pris(s, p, u):
            raise HTTPException(409, f"« {p} » est déjà pris, essaie un autre")
        u.pseudo, u.pseudo_choisi = p, True
    if ch.nom_dans_groupes is not None:
        u.nom_dans_groupes = ch.nom_dans_groupes
    if ch.photo is not None:
        if ch.photo and not ch.photo.startswith(("data:image/", "https://")):
            raise HTTPException(422, "Photo : data:image/… ou https://… attendu")
        u.photo = ch.photo  # "" = retirée
    if ch.prenom is not None:
        u.prenom = re.sub(r"\s+", " ", ch.prenom).strip()
    if ch.nom is not None:
        u.nom = re.sub(r"\s+", " ", ch.nom).strip()
    if ch.telephone is not None:
        u.telephone = ch.telephone.strip() or None
    if ch.telephone_buddies is not None:
        u.telephone_buddies = ch.telephone_buddies
    if ch.iban is not None:
        u.iban = normaliser_iban(ch.iban)
    if ch.wero is not None:
        u.wero = ch.wero
    if ch.wero_numero is not None:
        u.wero_numero = re.sub(r"\s+", " ", ch.wero_numero).strip() or None
    if ch.voiture_modele is not None:
        u.voiture_modele = re.sub(r"\s+", " ", ch.voiture_modele).strip() or None
    if ch.voiture_forme is not None:
        u.voiture_forme = ch.voiture_forme or None
    if ch.voiture_couleur is not None:
        u.voiture_couleur = ch.voiture_couleur or None
    if ch.voiture_energie is not None:
        u.voiture_energie = ch.voiture_energie or None
    if ch.voiture_conso is not None:
        u.voiture_conso = round(ch.voiture_conso, 1) or None
    if ch.voiture_usure is not None:
        u.voiture_usure = ch.voiture_usure
    buddies.profil_change(s, u)
    s.commit()
    secouer(s, u)
    return profil(u)


def logto_supprimer(sub: str) -> None:
    """Efface la personne chez Logto (son e-mail, ses connexions Google) ; sans accès de gestion, rien."""
    if not (M2M_ID and M2M_SECRET) or not logto_utilisateur(sub):  # logto_utilisateur renouvelle le jeton
        return
    try:
        req = urllib.request.Request(f"{LOGTO_INTERNE}/api/users/{urllib.parse.quote(sub)}", method="DELETE")
        req.add_header("Authorization", f"Bearer {_m2m['jeton']}")
        urllib.request.urlopen(req, timeout=10).close()
    except Exception as e:
        print("Logto : suppression impossible :", e, flush=True)


@app.delete("/moi")
def supprimer_moi(j: dict = Depends(jeton_requis), s: Session = Depends(db)):
    """Supprimer mon compte (exigé par le Play Store) : voir buddies.supprimer_compte pour ce qui part et ce qui reste."""
    u = utilisateur(s, j)
    buddies.supprimer_compte(s, u)
    s.commit()
    logto_supprimer(j["sub"])
    return {"ok": True}


# ---------------------------------------------------------------- Buddies (bloc 1)

class Synchro(BaseModel):
    ops: list[dict[str, Any]] = Field(default_factory=list, max_length=500)
    depuis: str | None = None
    # L'appareil qui envoie : son propre événement ne lui revient pas (il vient de se synchroniser).
    appareil: str | None = Field(None, max_length=64)


# ---------------------------------------------------------------- flux d'événements (SSE, comme AppBase)

flux = Evenements()
# Entre deux vrais événements, un commentaire SSE (ligne « : », ignorée par EventSource) toutes les 20 s : sans ça,
# un proxy (Caddy) ou le réseau mobile coupe une connexion muette, et le téléphone ne le voit qu'au prochain essai.
DELAI_PING_SECONDES = 20


def secouer(s: Session, u: Utilisateur, qui: set | None = None, sauf: str | None = None) -> None:
    """« Un événement pour tout » (Seb, 27/11) : quelque chose a changé pour ces comptes (par défaut tous ceux que
    mes changements touchent, mes autres appareils compris) ; leurs appareils à l'écran se synchronisent tout de
    suite. L'événement ne porte pas la donnée : elle arrive par la synchro, comme toujours."""
    for x in qui if qui is not None else buddies.concernes(s, u):
        flux.publier(x, {"type": "synchro", "sauf": sauf})


def secouer_ceux(qui: set) -> None:
    """Comme `secouer`, hors d'une requête (réponse de Bud au support, écrite en arrière-plan)."""
    for x in qui:
        flux.publier(x, {"type": "synchro", "sauf": None})


def jeton_du_flux(jeton: str = "") -> dict[str, Any]:
    """EventSource n'envoie pas d'en-tête : le jeton voyage dans l'adresse (comme AppBase)."""
    return verifier(jeton)


@app.get("/buddies/evenements")
def evenements(j: dict = Depends(jeton_du_flux)):
    """Le flux d'un appareil connecté : un événement à chaque changement qui concerne ce compte."""
    # Une session courte, refermée avant le flux : il vit des heures, il ne doit pas garder une connexion à la base.
    with Sessions() as s:
        qui = utilisateur(s, j).id
    return StreamingResponse(generateur_evenements(qui), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


async def generateur_evenements(qui: uuid.UUID):
    queue = flux.abonner(qui)
    try:
        # Un premier commentaire tout de suite : certains proxies attendent le premier octet pour ouvrir (onopen).
        yield ": connecte\n\n"
        while True:
            try:
                evenement = await asyncio.wait_for(queue.get(), timeout=DELAI_PING_SECONDES)
            except asyncio.TimeoutError:
                yield ": ping\n\n"
                continue
            yield f"data: {json.dumps(evenement)}\n\n"
    finally:
        # Le client a fermé : sans ce désabonnement, une file morte resterait pour toujours.
        flux.desabonner(qui, queue)


@app.post("/buddies/sync")
def buddies_sync(corps: Synchro, j: dict = Depends(jeton_requis), s: Session = Depends(db)):
    try:
        buddies.date(corps.depuis)
    except ValueError as e:
        raise HTTPException(422, "depuis : date ISO attendue") from e
    u = utilisateur(s, j)
    avant = buddies.concernes(s, u) if corps.ops else set()
    r = buddies.synchroniser(s, u, corps.ops, corps.depuis)
    # Événement à tous ceux que ces opérations touchent : ceux d'avant aussi (un buddy retiré, un groupe quitté).
    if len(r["refus"]) < len(corps.ops):
        # Un buddy invité dans l'appli (§7.37) n'est dans aucun de mes groupes : il est secoué aussi.
        secouer(s, u, avant | buddies.concernes(s, u) | s.info.pop("invites", set()), corps.appareil)
    # 🔔 Nouveaux messages : une notification aux autres (en arrière-plan, sans clé Firebase : rien).
    nouveaux = s.info.pop("nouveaux_messages", [])
    for qui, data in buddies.a_prevenir(s, u, nouveaux):
        appels.sonner(Sessions, qui, data, ttl="86400s")
    # 🐻 Un message dans « Support Seb » : première analyse, puis Bud répond (support_tri.py, §7.43).
    for mid in support_tri.a_analyser(s, nouveaux):
        support_tri.lancer(Sessions, mid, secouer_ceux)
    # 💶 Paiements, traces et photos partagées (buddies.prevenir) : même forme qu'un message.
    for qui, data in s.info.pop("a_prevenir", []):
        appels.sonner(Sessions, qui, data, ttl="86400s")
    # 🚗📍 Voiture garée ou enlevée, position allumée ou éteinte : push silencieux, les buddies se synchronisent.
    if s.info.pop("secouer", False):
        appels.sonner(Sessions, buddies.copains(s, u), {"type": "synchro"}, ttl="600s")
    # ✉ Invitations par mail : envoyées par Brevo après l'enregistrement (en arrière-plan).
    if mails_ := s.info.pop("mails", []):
        mails.en_arriere_plan(lambda: buddies.envoyer_mails(Sessions, mails_))
    return r


class JetonPosition(BaseModel):
    jusqu: int


@app.post("/buddies/jeton-position")
def jeton_position(corps: JetonPosition, j: dict = Depends(jeton_requis), s: Session = Depends(db)):
    """📍 Un jeton pour que le service Android envoie lui-même mes positions jusqu'à la fin de l'épingle, sans la
    WebView (Seb, 6/12 : sur Samsung, écran verrouillé, la position de Benoît ne partait pas). Un seul à la fois."""
    u = utilisateur(s, j)
    jeton = secrets.token_urlsafe(32)
    u.jeton_position = buddies.empreinte(jeton)
    u.jeton_position_jusqu = min(corps.jusqu, int(time.time() * 1000) + buddies.JOUR_MS)
    s.commit()
    return {"jeton": jeton}


class PositionDirecte(BaseModel):
    lat: float
    lon: float
    alt: float | None = None
    t: int
    en_voiture: bool = False


@app.post("/buddies/position-directe")
def position_directe(corps: PositionDirecte, x_jeton_position: str = Header(""), s: Session = Depends(db)):
    """📍 Une position du service Android (EpingleService.java), avec le jeton de /buddies/jeton-position."""
    u = s.scalar(select(Utilisateur).where(Utilisateur.jeton_position == buddies.empreinte(x_jeton_position))) if x_jeton_position else None
    if u is None or (u.jeton_position_jusqu or 0) + buddies.MARGE_MS < int(time.time() * 1000):
        raise HTTPException(401, "Jeton de position refusé")
    try:
        posees = buddies.positions_directes(s, u, corps.model_dump())
    except ValueError as e:
        raise HTTPException(422, "Position impossible") from e
    s.commit()
    if posees:
        secouer(s, u)
    return {"ok": True, "posees": posees}


class Ecrit(BaseModel):
    cle: str


@app.post("/buddies/ecrit")
def buddies_ecrit(corps: Ecrit, j: dict = Depends(jeton_requis), s: Session = Depends(db)):
    """« écrit… » : je tape dans cette conversation (les autres le voient à leur prochaine synchro, 12 s au plus)."""
    try:
        u = utilisateur(s, j)
        buddies.ecrit(s, u, corps.cle)
    except (buddies.Refus, ValueError) as e:
        raise HTTPException(404, "Conversation inconnue") from e
    secouer(s, u)
    return {"ok": True}


def photo_visible(s: Session, j: dict, pid: str, taille: str):
    if taille not in buddies.TAILLES:
        raise HTTPException(404, "Taille inconnue")
    try:
        return buddies.photo_de(s, utilisateur(s, j), pid)
    except (buddies.Refus, ValueError) as e:
        raise HTTPException(404, "Photo inconnue") from e


# ---------- Photo de ma voiture (Seb, 5/12) ----------
DOSSIER_VOITURES = os.path.join(os.environ.get("COMPTES_DOSSIER", "/data"), "voitures")
PHOTO_VOITURE_MAX = 12_000_000


async def detourer_voiture(octets: bytes) -> bytes | None:
    """Plaque floutée et fond enlevé par photo_voiture.py, lancé à part (la mémoire du détourage est rendue
    juste après). None : pas de voiture au milieu de la photo."""
    p = await asyncio.create_subprocess_exec(
        sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), "photo_voiture.py"),
        stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE,
        env={**os.environ, "MODELES_DIR": os.path.join(os.environ.get("COMPTES_DOSSIER", "/data"), "modeles")})
    sortie, erreur = await asyncio.wait_for(p.communicate(octets), timeout=300)  # 1re fois : téléchargement des modèles
    if p.returncode == 2:
        return None
    if p.returncode != 0 or not sortie.startswith(b"\x89PNG"):
        raise HTTPException(503, f"Détourage impossible : {erreur.decode(errors='replace')[-300:]}")
    return sortie


def _photo_voiture(u: Utilisateur, essai: bool = False) -> str:
    return os.path.join(DOSSIER_VOITURES, f"{u.id}{'-essai' if essai else ''}.png")


_detourages = asyncio.Semaphore(1)  # une photo à la fois : le VPS sert aussi le reste


@app.post("/moi/voiture/photo")
async def essayer_photo_voiture(req: Request, u: Utilisateur = Depends(moi_requis)):
    """La photo (JPEG ou PNG) → la voiture détourée, plaque floutée, en PNG. Gardée à part jusqu'à Valider."""
    corps = await req.body()
    if len(corps) > PHOTO_VOITURE_MAX or not corps.startswith((b"\xff\xd8", b"\x89PNG")):
        raise HTTPException(422, "Photo JPEG ou PNG attendue")
    async with _detourages:
        png = await detourer_voiture(corps)
    if png is None:
        raise HTTPException(422, "Je ne trouve pas de voiture au milieu de la photo")
    os.makedirs(DOSSIER_VOITURES, exist_ok=True)
    with open(_photo_voiture(u, True) + ".tmp", "wb") as f:
        f.write(png)
    os.replace(_photo_voiture(u, True) + ".tmp", _photo_voiture(u, True))
    return Response(png, media_type="image/png")


@app.post("/moi/voiture/photo/valider")
def valider_photo_voiture(u: Utilisateur = Depends(moi_requis), s: Session = Depends(db)):
    try:
        os.replace(_photo_voiture(u, True), _photo_voiture(u))
    except OSError as e:
        raise HTTPException(404, "Pas de photo à valider") from e
    u.voiture_photo = int(time.time())
    buddies.profil_change(s, u)
    s.commit()
    return profil(u)


@app.delete("/moi/voiture/photo")
def enlever_photo_voiture(u: Utilisateur = Depends(moi_requis), s: Session = Depends(db)):
    """« Garder le dessin » : la photo part, la silhouette dessinée revient."""
    for essai in (False, True):
        try:
            os.remove(_photo_voiture(u, essai))
        except OSError:
            pass
    u.voiture_photo = None
    buddies.profil_change(s, u)
    s.commit()
    return profil(u)


@app.get("/moi/voiture/photo")
def lire_photo_voiture(u: Utilisateur = Depends(moi_requis)):
    if not u.voiture_photo or not os.path.exists(_photo_voiture(u)):
        raise HTTPException(404, "Pas de photo")
    return FileResponse(_photo_voiture(u), media_type="image/png")


@app.get("/buddies/voitures/{qui}/photo")
def lire_photo_voiture_buddy(qui: str, u: Utilisateur = Depends(moi_requis), s: Session = Depends(db)):
    """La photo détourée de la voiture d'un buddy (membre d'un de mes groupes), pour sa voiture garée sur la carte."""
    try:
        v = s.get(Utilisateur, uuid.UUID(qui))
    except ValueError as e:
        raise HTTPException(404, "Pas de photo") from e
    if v is None or not buddies.voit_ma_voiture(s, u, v.id):
        raise HTTPException(404, "Pas de photo")
    return lire_photo_voiture(v)


@app.put("/buddies/photos/{pid}/{taille}")
async def envoyer_photo(pid: str, taille: str, req: Request, j: dict = Depends(jeton_requis), s: Session = Depends(db)):
    """Le fichier d'une photo annoncée par la synchro (seul l'auteur l'envoie ; renvoyer remplace)."""
    p = photo_visible(s, j, pid, taille)
    if p.par != utilisateur(s, j).id:
        raise HTTPException(403, "Seul l'auteur envoie sa photo")
    corps = await req.body()
    if taille == "video":
        if not p.video or len(corps) > buddies.TAILLES[taille] or not buddies.format_video(corps):
            raise HTTPException(422, "Film MP4 ou WebM attendu, trop gros ou illisible")
    elif len(corps) > buddies.TAILLES[taille] or not corps.startswith(b"\xff\xd8"):
        raise HTTPException(422, "JPEG attendu, trop gros ou illisible")
    os.makedirs(buddies.DOSSIER_PHOTOS, exist_ok=True)
    chemin = buddies.fichier_photo(p.id, taille)
    with open(chemin + ".tmp", "wb") as f:
        f.write(corps)
    os.replace(chemin + ".tmp", chemin)
    # Arrivée : la grande image d'une photo, le film d'une vidéo.
    if taille == ("video" if p.video else "grande") and not p.envoyee:
        p.envoyee = True
        p.modifie_le = maintenant()
        s.commit()
        secouer(s, utilisateur(s, j))
    return {"ok": True}


@app.get("/buddies/photos/{pid}/{taille}")
def lire_photo(pid: str, taille: str, j: dict = Depends(jeton_requis), s: Session = Depends(db)):
    p = photo_visible(s, j, pid, taille)
    try:
        with open(buddies.fichier_photo(p.id, taille), "rb") as f:
            corps = f.read()
            # Une photo ne change jamais : le téléphone la garde.
            return Response(corps, media_type=(buddies.format_video(corps) or "video/mp4") if taille == "video" else "image/jpeg",
                            headers={"Cache-Control": "private, max-age=31536000, immutable"})
    except OSError as e:
        raise HTTPException(404, "Pas encore arrivée") from e


def fichier_du_message(s: Session, j: dict, fid: str):
    try:
        f = s.get(buddies.FichierBuddy, uuid.UUID(fid))
    except ValueError as e:
        raise HTTPException(404, "Fichier inconnu") from e
    u = utilisateur(s, j)
    if f is None or (f.par != u.id and not buddies.fichier_lisible(s, u, f.id)):
        raise HTTPException(404, "Fichier inconnu")
    return f, u


@app.put("/buddies/fichiers/{fid}")
async def envoyer_fichier(fid: str, req: Request, j: dict = Depends(jeton_requis), s: Session = Depends(db)):
    """Le fichier joint à un message (§7.13), annoncé par la synchro ; seul l'auteur l'envoie, renvoyer remplace."""
    f, u = fichier_du_message(s, j, fid)
    if f.par != u.id:
        raise HTTPException(403, "Seul l'auteur envoie son fichier")
    os.makedirs(buddies.DOSSIER_FICHIERS, exist_ok=True)
    chemin = os.path.join(buddies.DOSSIER_FICHIERS, str(f.id))
    n = 0
    with open(chemin + ".tmp", "wb") as sortie:
        async for bout in req.stream():
            n += len(bout)
            if n > min(f.taille, buddies.max_fichier(f.mime)):
                sortie.close()
                os.remove(chemin + ".tmp")
                raise HTTPException(413, "Plus gros qu'annoncé")
            sortie.write(bout)
    os.replace(chemin + ".tmp", chemin)
    if not f.envoye:
        f.envoye = True
        mids = []
        for m in s.scalars(select(buddies.MessageBuddy).where(buddies.MessageBuddy.fichier_id == f.id)):
            m.modifie_le = maintenant()
            mids.append(m.id)
        s.commit()
        # 🐻 La capture d'un message de « Support Seb » vient d'arriver : l'analyse peut la lire (§7.43).
        for mid in support_tri.a_analyser(s, mids):
            support_tri.lancer(Sessions, mid, secouer_ceux)
        secouer(s, u)
    return {"ok": True}


@app.get("/buddies/fichiers/{fid}")
def lire_fichier(fid: str, j: dict = Depends(jeton_requis), s: Session = Depends(db)):
    f, _ = fichier_du_message(s, j, fid)
    chemin = os.path.join(buddies.DOSSIER_FICHIERS, str(f.id))
    if not os.path.exists(chemin):
        raise HTTPException(404, "Pas encore arrivé")
    return FileResponse(chemin, media_type=f.mime, filename=f.nom, headers={"Cache-Control": "private, max-age=31536000, immutable"})


# ---------------------------------------------------------------- 📞 appels (bloc 10)

class AmiAInviter(BaseModel):
    nom: str = Field("", max_length=80)
    email: str = Field(min_length=3, max_length=320)


@app.post("/inviter-appli")
def inviter_appli(a: AmiAInviter, j: dict = Depends(jeton_requis), s: Session = Depends(db)):
    """Profil › Inviter un ami : un mail pour installer Mountain Buddies, sans groupe (Seb, 26/11)."""
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", a.email.strip()):
        raise HTTPException(409, "Adresse e-mail invalide")
    u = utilisateur(s, j)
    try:
        mails.appli(a.email.strip(), a.nom.strip(), buddies.personne(u, public=True)["pseudo"], repondre_a=u.email)
    except Exception as e:  # noqa: BLE001
        raise HTTPException(409, "Le mail n'est pas parti, réessaie plus tard") from e
    return {"ok": True}


class UnAppareil(BaseModel):
    jeton: str = Field(min_length=20, max_length=400)
    plateforme: str = Field("android", max_length=20)


class Destination(BaseModel):
    groupe: str | None = None
    sortie: str | None = None


class Presence(BaseModel):
    en_ligne: bool


def refus(f):
    try:
        return f()
    except buddies.Refus as e:
        raise HTTPException(409, str(e)) from e
    except (ValueError, KeyError) as e:
        raise HTTPException(422, "Demande mal formée") from e


@app.post("/appareils")
def appareil(a: UnAppareil, j: dict = Depends(jeton_requis), s: Session = Depends(db)):
    appels.enregistrer_appareil(s, utilisateur(s, j), a.jeton, a.plateforme)
    return {"ok": True}


@app.post("/appels")
def appeler(d: Destination, j: dict = Depends(jeton_requis), s: Session = Depends(db)):
    u = utilisateur(s, j)
    r = refus(lambda: appels.appeler(s, Sessions, u, d.groupe, d.sortie))
    secouer(s, u)
    return r


@app.post("/appels/{aid}/rejoindre")
def rejoindre_appel(aid: str, j: dict = Depends(jeton_requis), s: Session = Depends(db)):
    u = utilisateur(s, j)
    return refus(lambda: appels.rejoindre(s, u, aid))


@app.post("/cartes/{mid}")
def salle_carte(mid: str, j: dict = Depends(jeton_requis), s: Session = Depends(db)):
    """🗺 Entrer dans la salle muette d'un message « carte » (montrer ou suivre une carte en s'écrivant)."""
    u = utilisateur(s, j)
    return refus(lambda: appels.salle_carte(s, u, mid))


# 🗺 « Montrer ma carte » hors appel par REST + SSE (Seb, 29/11) : cartes_montrees.py.
class MorceauCarte(BaseModel):
    """Un morceau de l'état de celui qui montre, tel que l'appli l'envoie (appel.ts, MsgCarte) : une seule nature
    (carte, traces, trait, profil, ecran, edition ou carteFin), son époque `s` et son numéro `n`."""
    model_config = {"extra": "allow"}
    s: int = 0
    n: int = 0


class DoigtCarte(BaseModel):
    doigt: list[float] | None = Field(None, min_length=2, max_length=2)
    dn: int


def auteur_carte(s: Session, m) -> dict[str, Any]:
    a = s.get(Utilisateur, m.par)
    return buddies.personne(a) if a else {"id": str(m.par), "pseudo": "?"}


@app.post("/cartes/{mid}/etat")
def carte_etat(mid: str, morceau: MorceauCarte, j: dict = Depends(jeton_requis), s: Session = Depends(db)):
    """Celui qui montre envoie un morceau de son état ; il part aussitôt chez ceux qui suivent (flux SSE)."""
    u = utilisateur(s, j)
    c = refus(lambda: appels.carte_de(s, u, mid))
    if c.par != u.id:
        raise HTTPException(403, "Ce n'est pas ta carte")
    m = morceau.model_dump()
    return {"ok": refus(lambda: cartes_montrees.deposer(str(c.id), buddies.personne(u), m, flux.publier))}


@app.get("/cartes/{mid}/etat")
def carte_lire(mid: str, j: dict = Depends(jeton_requis), s: Session = Depends(db)):
    """Celui qui suit : l'état complet, en arrivant et après chaque reconnexion du flux."""
    u = utilisateur(s, j)
    c = refus(lambda: appels.carte_de(s, u, mid))
    cartes_montrees.suivre(str(c.id), str(u.id), auteur_carte(s, c))
    return cartes_montrees.lire(str(c.id), str(u.id))


@app.post("/cartes/{mid}/doigt")
def carte_doigt(mid: str, d: DoigtCarte, j: dict = Depends(jeton_requis), s: Session = Depends(db)):
    """📍 Mon repère sur la carte montrée (null : enlevé), chez tous les autres."""
    u = utilisateur(s, j)
    c = refus(lambda: appels.carte_de(s, u, mid))
    de = buddies.personne(u)
    cartes_montrees.doigt(str(c.id), {"id": de["id"], "pseudo": de["pseudo"]}, d.doigt, d.dn, flux.publier)
    return {"ok": True}


@app.post("/cartes/{mid}/quitter")
def carte_quitter(mid: str, j: dict = Depends(jeton_requis), s: Session = Depends(db)):
    u = utilisateur(s, j)
    cartes_montrees.quitter(str(uuid.UUID(mid)), str(u.id))
    return {"ok": True}


class CarteAppel(BaseModel):
    on: bool


@app.post("/appels/{aid}/carte")
def carte_appel(aid: str, c: CarteAppel, j: dict = Depends(jeton_requis), s: Session = Depends(db)):
    """🗺 Je montre ma carte pendant l'appel (ou j'arrête) : notification à ceux qui sont en ligne."""
    u = utilisateur(s, j)
    return refus(lambda: appels.carte_en_appel(s, Sessions, u, aid, c.on))


@app.post("/appels/{aid}/presence")
def presence_appel(aid: str, p: Presence, j: dict = Depends(jeton_requis), s: Session = Depends(db)):
    u = utilisateur(s, j)
    r = refus(lambda: appels.presence(s, Sessions, u, aid, p.en_ligne))
    secouer(s, u)
    return r


class Ouverture(BaseModel):
    plateforme: str = Field("web", pattern="^(apk|play|web)$")
    version: str | None = Field(None, max_length=20)
    # Pour le journal du Super User : ouverture de l'appli, connexion (compte une ouverture), déconnexion (non).
    evenement: str = Field("ouverture", pattern="^(ouverture|connexion|deconnexion)$")


@app.post("/ouverture")
def ouverture(o: Ouverture, u: Utilisateur = Depends(moi_requis), s: Session = Depends(db)):
    """L'appli vient d'être ouverte (ou rouverte après un long moment), ou on s'y connecte : +1 ouverture
    aujourd'hui. Une déconnexion n'est notée que dans le journal."""
    u = s.merge(u)
    u.plateforme, u.version = o.plateforme, o.version
    buddies.noter(s, u, o.evenement, {"apk": "Android", "play": "Play Store", "web": "navigateur"}[o.plateforme])
    if o.evenement != "deconnexion":
        jour = maintenant().date()
        us = s.get(Usage, (u.id, jour)) or s.merge(Usage(utilisateur_id=u.id, jour=jour, ouvertures=0))
        us.ouvertures += 1
    s.commit()
    return {"ok": True}


LIEN_APK = os.environ.get("LIEN_APK", "https://mountainbuddies.silvaplana.cloud/app/apk/mountain-buddies-capacitor.apk")


@app.get("/telecharger")
def telecharger(s: Session = Depends(db)):
    """Bouton « Télécharger » de la page publique : +1 aujourd'hui, puis le fichier APK."""
    jour = maintenant().date()
    t = s.get(Telechargement, jour) or s.merge(Telechargement(jour=jour, nombre=0))
    t.nombre += 1
    s.commit()
    return RedirectResponse(LIEN_APK, status_code=302)


@app.get("/super/utilisateurs")
def super_utilisateurs(u: Utilisateur = Depends(moi_requis), s: Session = Depends(db)):
    """Onglet Utilisateurs du Super User (Seb, 27/11) : téléchargements, puis chaque compte avec son usage."""
    if not droits.est_super_user(u):
        raise HTTPException(403, "Réservé au Super User")
    semaine = maintenant().date() - timedelta(days=6)
    mois = maintenant().date() - timedelta(days=29)
    tel = {"total": int(s.scalar(select(func.coalesce(func.sum(Telechargement.nombre), 0)))),
           "semaine": int(s.scalar(select(func.coalesce(func.sum(Telechargement.nombre), 0)).where(Telechargement.jour >= semaine)))}
    usages: dict[uuid.UUID, list[Usage]] = {}
    for x in s.scalars(select(Usage).order_by(Usage.jour)):
        usages.setdefault(x.utilisateur_id, []).append(x)
    groupes: dict[uuid.UUID, list[str]] = {}
    for uid, nom in s.execute(select(Membre.utilisateur_id, Groupe.nom).join(Groupe, Groupe.id == Membre.groupe_id)
                              .where(Groupe.nature == "bande", Groupe.supprime_le.is_(None), Groupe.nom != "")):
        groupes.setdefault(uid, []).append(nom)
    comptes = []
    for x in s.scalars(select(Utilisateur).where(Utilisateur.supprime_le.is_(None)).order_by(Utilisateur.vu_le.desc())):
        l = usages.get(x.id, [])
        comptes.append({"id": str(x.id), "pseudo": x.pseudo or (x.email or "").split("@")[0], "email": x.email, "photo": x.photo,
                        "cree_le": iso(x.cree_le), "vu_le": iso(x.vu_le), "plateforme": x.plateforme, "version": x.version,
                        "jours": len(l), "ouvertures": sum(y.ouvertures for y in l), "groupes": sorted(groupes.get(x.id, [])),
                        "par_jour": {y.jour.isoformat(): y.ouvertures for y in l if y.jour >= mois}})
    s.execute(Journal.__table__.delete().where(Journal.quand < maintenant() - timedelta(days=90)))
    s.commit()
    noms = {c["id"]: c["pseudo"] for c in comptes}
    journal = [{"quand": iso(x.quand), "qui": str(x.utilisateur_id), "pseudo": noms.get(str(x.utilisateur_id), "?"),
                "quoi": x.quoi, "detail": x.detail}
               for x in s.scalars(select(Journal).order_by(Journal.quand.desc(), Journal.id.desc()).limit(500))]
    return {"telechargements": tel, "comptes": comptes, "journal": journal,
            "semaine": sum(1 for c in comptes if c["vu_le"] and c["vu_le"][:10] >= semaine.isoformat())}


# 📰 Actus du Super User (Seb, 30/11, spec/buddies.md §7.31) : le texte d'accueil (première ouverture) et des actus
# de temps à autre. Lues sans connexion : le panneau d'accueil s'ouvre avant qu'on se connecte.
def actu(a: Actu) -> dict[str, Any]:
    return {"id": str(a.id), "texte": a.texte, "accueil": a.accueil, "publiee_le": iso(a.publiee_le),
            "jusqu_au": a.jusqu_au.isoformat() if a.jusqu_au else None}


@app.get("/actus")
def actus(s: Session = Depends(db)):
    accueil = s.scalar(select(Actu).where(Actu.accueil).order_by(Actu.publiee_le.desc()).limit(1))
    en_cours = s.scalars(select(Actu).where(~Actu.accueil, Actu.jusqu_au >= maintenant().date())
                         .order_by(Actu.publiee_le.desc())).all()
    return {"accueil": actu(accueil) if accueil else None, "actus": [actu(a) for a in en_cours]}


def super_user_requis(u: Utilisateur = Depends(moi_requis)) -> Utilisateur:
    if not droits.est_super_user(u):
        raise HTTPException(403, "Réservé au Super User")
    return u


class NouvelleActu(BaseModel):
    texte: str = Field(min_length=1, max_length=4000)
    accueil: bool = False
    jusqu_au: date | None = None


@app.get("/super/actus")
def super_actus(_u: Utilisateur = Depends(super_user_requis), s: Session = Depends(db)):
    return [actu(a) for a in s.scalars(select(Actu).order_by(Actu.publiee_le.desc()).limit(100))]


@app.post("/super/actus")
def publier_actu(n: NouvelleActu, u: Utilisateur = Depends(super_user_requis), s: Session = Depends(db)):
    if not n.accueil and (n.jusqu_au is None or n.jusqu_au < maintenant().date()):
        raise HTTPException(422, "Une actu a besoin d'une date de fin, aujourd'hui ou plus tard")
    a = Actu(texte=n.texte.strip(), accueil=n.accueil, jusqu_au=None if n.accueil else n.jusqu_au, par=u.id)
    s.add(a)
    s.commit()
    return actu(a)


@app.delete("/super/actus/{aid}")
def retirer_actu(aid: uuid.UUID, _u: Utilisateur = Depends(super_user_requis), s: Session = Depends(db)):
    """Retirer une actu ; retirer l'accueil remet le précédent (ou le texte d'origine de l'appli)."""
    a = s.get(Actu, aid)
    if a:
        s.delete(a)
        s.commit()
    return {"ok": True}


# ⚙ Réglages de l'appli pour tout le monde, choisis par le Super User (Seb, 30/11). Lus sans connexion, comme les actus.
@app.get("/reglages")
def reglages(s: Session = Depends(db)):
    r = s.get(Reglage, "facon_icones")
    # « Un souci » / « Un avis » (Seb, 1/12) : montrés pendant la phase de test, jusqu'à ce que le Super User les cache.
    a = s.get(Reglage, "avis_testeurs")
    # Appels imposés pour les essais (Seb, 5/12) : « chacun » laisse le choix du profil, sinon tout le monde pareil.
    ap = s.get(Reglage, "appels")
    # Modèle de Bud pour tout le monde (Seb, 5/12) : lu par le relais IA à chaque question, Sonnet par défaut.
    b = s.get(Reglage, "bud_modele")
    # Bud répond dans « Support Seb » (Seb, 5/12, §7.43) : allumé, jusqu'à ce que le Super User le coupe.
    sb = s.get(Reglage, "support_bud")
    return {"support_bud": sb.valeur != "0" if sb else True,
            "facon_icones": r.valeur if r else "fleche", "avis_testeurs": a.valeur != "0" if a else True,
            "appels": ap.valeur if ap else "chacun", "bud_modele": b.valeur if b else "sonnet"}


class NouveauxReglages(BaseModel):
    facon_icones: str | None = Field(default=None, pattern="^(fleche|joystick|pastille|rose|chacun)$")
    avis_testeurs: bool | None = None
    appels: str | None = Field(default=None, pattern="^(chacun|appli|telephone)$")
    bud_modele: str | None = Field(default=None, pattern="^(sonnet|opus|haiku)$")
    support_bud: bool | None = None


@app.put("/super/reglages")
def changer_reglages(n: NouveauxReglages, _u: Utilisateur = Depends(super_user_requis), s: Session = Depends(db)):
    for cle, valeur in (("facon_icones", n.facon_icones),
                        ("avis_testeurs", None if n.avis_testeurs is None else "1" if n.avis_testeurs else "0"),
                        ("appels", n.appels),
                        ("bud_modele", n.bud_modele),
                        ("support_bud", None if n.support_bud is None else "1" if n.support_bud else "0")):
        if valeur is None:
            continue
        r = s.get(Reglage, cle)
        if r:
            r.valeur = valeur
        else:
            s.add(Reglage(cle=cle, valeur=valeur))
    s.commit()
    return reglages(s)


class Annonce(BaseModel):
    texte: str = Field(min_length=1, max_length=2000)
    a: uuid.UUID | None = None  # vide : tout le monde


@app.post("/super/message")
def super_message(n: Annonce, u: Utilisateur = Depends(super_user_requis), s: Session = Depends(db)):
    """✉ Le Super User écrit à une personne ou à tout le monde (Seb, 30/11) : pas une actu, un message dans la
    discussion « Mountain Buddies » de chacun, avec la notification habituelle ; chacun peut répondre en privé."""
    try:
        mids = buddies.annoncer(s, u, n.texte, n.a)
    except buddies.Refus as e:
        raise HTTPException(409, str(e)) from e
    for qui, data in buddies.a_prevenir(s, u, mids):
        appels.sonner(Sessions, qui, data, ttl="86400s")
    secouer(s, u)
    return {"envoyes": len(mids)}


# 📓 Journaux de diagnostic des téléphones (Seb, 27/11 : « que tu puisses toi-même voir les logs »). Les téléphones
# déposent leur journal (appels, « Suis ma carte » : tailles, délais, route réseau ; ni messages ni positions) ;
# Claude le lit avec un jeton tiré au hasard ici, gardé dans /data, jamais dans le dépôt (public). Le Super User le
# voit dans l'appli pour le copier dans les réglages de Claude. 7 jours, 200 fichiers de 400 Ko au plus.
DOSSIER_JOURNAUX = os.path.join(os.environ.get("COMPTES_DOSSIER", "/data"), "journaux")


def jeton_journaux() -> str:
    f = os.path.join(os.environ.get("COMPTES_DOSSIER", "/data"), "journaux-jeton")
    try:
        with open(f, encoding="utf-8") as x:
            j = x.read().strip()
        if j:
            return j
    except OSError:
        pass
    j = secrets.token_urlsafe(32)
    os.makedirs(os.path.dirname(f), exist_ok=True)
    with open(os.open(f, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w", encoding="utf-8") as x:
        x.write(j)
    return j


class JournalAppareil(BaseModel):
    texte: str = Field(max_length=400_000)
    raison: str = Field("", max_length=60)


@app.post("/journaux")
def deposer_journal(j: JournalAppareil, u: Utilisateur = Depends(moi_requis)):
    os.makedirs(DOSSIER_JOURNAUX, exist_ok=True)
    qui = re.sub(r"[^A-Za-z0-9_-]", "", (u.pseudo or "")[:20]) or "x"
    nom = f"{maintenant():%Y%m%d-%H%M%S}-{qui}-{uuid.uuid4().hex[:6]}.txt"
    with open(os.path.join(DOSSIER_JOURNAUX, nom), "w", encoding="utf-8") as f:
        f.write(f"# {u.pseudo} · {u.plateforme or '?'} {u.version or ''} · {j.raison}\n{j.texte}\n")
    fichiers = sorted(os.listdir(DOSSIER_JOURNAUX), reverse=True)
    limite = time.time() - 7 * 86400
    for i, x in enumerate(fichiers):
        p = os.path.join(DOSSIER_JOURNAUX, x)
        if i >= 200 or os.path.getmtime(p) < limite:
            os.remove(p)
    return {"ok": True}


@app.get("/journaux", response_class=PlainTextResponse)
def lire_journaux(x_journal_jeton: str = Header(""), n: int = 6, qui: str = ""):
    """Les `n` derniers journaux déposés (d'un pseudo si `qui`), en texte. Jeton faux ou absent : 404."""
    if not x_journal_jeton or not hmac.compare_digest(x_journal_jeton, jeton_journaux()):
        raise HTTPException(404, "Not Found")
    try:
        fichiers = sorted(os.listdir(DOSSIER_JOURNAUX), reverse=True)
    except OSError:
        fichiers = []
    if qui:
        fichiers = [x for x in fichiers if f"-{qui}-" in x]
    morceaux = []
    for x in fichiers[:max(1, min(n, 40))]:
        with open(os.path.join(DOSSIER_JOURNAUX, x), encoding="utf-8") as f:
            morceaux.append(f"===== {x} =====\n{f.read()}")
    return "\n".join(morceaux)[-3_000_000:] or "(aucun journal)"


# Mode diagnostic (Seb, 27/11 : « que le journal s'active seulement si on le demande ») : le Super User l'allume pour
# une heure, pour tous les téléphones ; ils écrivent alors le journal détaillé et l'envoient ici.
FICHIER_DIAGNOSTIC = os.path.join(os.environ.get("COMPTES_DOSSIER", "/data"), "journaux-diagnostic")


def diagnostic_jusqua() -> float:
    try:
        with open(FICHIER_DIAGNOSTIC, encoding="utf-8") as f:
            t = float(f.read().strip() or 0)
    except (OSError, ValueError):
        return 0
    return t if t > time.time() else 0


@app.get("/journaux/mode")
def mode_journal(u: Utilisateur = Depends(moi_requis)):
    return {"diagnostic_jusqua": diagnostic_jusqua()}


class ModeJournal(BaseModel):
    on: bool


@app.post("/journaux/mode")
def changer_mode_journal(m: ModeJournal, u: Utilisateur = Depends(moi_requis)):
    if not droits.est_super_user(u):
        raise HTTPException(403, "Réservé au Super User")
    os.makedirs(os.path.dirname(FICHIER_DIAGNOSTIC), exist_ok=True)
    with open(FICHIER_DIAGNOSTIC, "w", encoding="utf-8") as f:
        f.write(str(time.time() + 3600 if m.on else 0))
    return {"diagnostic_jusqua": diagnostic_jusqua()}


@app.get("/super/jeton-journaux")
def super_jeton_journaux(u: Utilisateur = Depends(moi_requis)):
    if not droits.est_super_user(u):
        raise HTTPException(403, "Réservé au Super User")
    return {"jeton": jeton_journaux()}


# 💥 Rapports de plantage (Seb, 3/12 : « un copain m'a dit que son appli a crashé »). Le téléphone écrit le rapport
# au moment du plantage et l'envoie ici à l'ouverture suivante ; gardé 30 jours, lu par le Super User dans l'appli et
# par Claude avec le jeton des journaux. Le Super User est prévenu (une notification par personne et par heure au plus).
DOSSIER_CRASHS = os.path.join(os.environ.get("COMPTES_DOSSIER", "/data"), "crashs")
_crash_prevenu: dict[uuid.UUID, float] = {}


class Crash(BaseModel):
    texte: str = Field(max_length=300_000)
    resume: str = Field("", max_length=200)  # « IllegalStateException: … », montré dans la notification


@app.post("/crashs")
def deposer_crash(c: Crash, u: Utilisateur = Depends(moi_requis), s: Session = Depends(db)):
    os.makedirs(DOSSIER_CRASHS, exist_ok=True)
    qui = re.sub(r"[^A-Za-z0-9_-]", "", (u.pseudo or "")[:20]) or "x"
    nom = f"{maintenant():%Y%m%d-%H%M%S}-{qui}-{uuid.uuid4().hex[:6]}.txt"
    resume = c.resume.replace("\n", " ").strip()
    with open(os.path.join(DOSSIER_CRASHS, nom), "w", encoding="utf-8") as f:
        f.write(f"# {u.pseudo} · {u.plateforme or '?'} {u.version or ''} · {resume}\n{c.texte}\n")
    limite = time.time() - 30 * 86400
    for i, x in enumerate(sorted(os.listdir(DOSSIER_CRASHS), reverse=True)):
        p = os.path.join(DOSSIER_CRASHS, x)
        if i >= 500 or os.path.getmtime(p) < limite:
            os.remove(p)
    buddies.noter(s, u, "crash", resume)
    s.commit()
    if time.time() - _crash_prevenu.get(u.id, 0) > 3600:
        _crash_prevenu[u.id] = time.time()
        sus = [x for x in s.scalars(select(Utilisateur.id).where(Utilisateur.super_user)) if x != u.id]
        if sus:
            appels.sonner(Sessions, sus, {"type": "crash", "cle": "crash", "titre": "💥 L'appli a planté",
                                          "de": personne_pseudo(u), "texte": resume or "sans détail"}, ttl="86400s")
    return {"ok": True}


def personne_pseudo(u: Utilisateur) -> str:
    return u.pseudo or (u.email or "").split("@")[0] or "?"


def crashs_recents(n: int) -> list[str]:
    try:
        return sorted(os.listdir(DOSSIER_CRASHS), reverse=True)[:n]
    except OSError:
        return []


@app.get("/super/crashs")
def super_crashs(_u: Utilisateur = Depends(super_user_requis)):
    """Les 100 derniers plantages : quand, qui, et la première ligne du rapport."""
    l = []
    for x in crashs_recents(100):
        with open(os.path.join(DOSSIER_CRASHS, x), encoding="utf-8") as f:
            tete = f.readline().lstrip("# ").strip()
        l.append({"nom": x, "quand": iso(datetime.fromtimestamp(os.path.getmtime(os.path.join(DOSSIER_CRASHS, x)), timezone.utc)),
                  "tete": tete[:300]})
    return {"crashs": l}


@app.get("/super/crashs/{nom}", response_class=PlainTextResponse)
def super_crash(nom: str, _u: Utilisateur = Depends(super_user_requis)):
    if not re.fullmatch(r"[A-Za-z0-9_.-]+\.txt", nom) or nom not in crashs_recents(10_000):
        raise HTTPException(404, "Introuvable")
    with open(os.path.join(DOSSIER_CRASHS, nom), encoding="utf-8") as f:
        return f.read()


@app.get("/crashs", response_class=PlainTextResponse)
def lire_crashs(x_journal_jeton: str = Header(""), n: int = 10):
    """Pour Claude, avec le jeton des journaux : les `n` derniers rapports en texte. Jeton faux ou absent : 404."""
    if not x_journal_jeton or not hmac.compare_digest(x_journal_jeton, jeton_journaux()):
        raise HTTPException(404, "Not Found")
    morceaux = []
    for x in crashs_recents(max(1, min(n, 50))):
        with open(os.path.join(DOSSIER_CRASHS, x), encoding="utf-8") as f:
            morceaux.append(f"===== {x} =====\n{f.read()}")
    return "\n".join(morceaux)[-3_000_000:] or "(aucun plantage)"


def jeton_ok(x: str) -> None:
    if not x or not hmac.compare_digest(x, jeton_journaux()):
        raise HTTPException(404, "Not Found")


@app.get("/retours", response_class=PlainTextResponse)
def lire_retours(x_journal_jeton: str = Header(""), depuis: str = "", s: Session = Depends(db)):
    """Pour Claude (Seb, 5/12 : il traite les retours des testeurs chaque soir), avec le jeton des journaux : les
    messages des discussions de support depuis `depuis` (ISO, 7 jours par défaut), qui écrit et ce qu'il joint."""
    jeton_ok(x_journal_jeton)
    from modeles import FichierBuddy, MessageBuddy, TicketSupport
    try:
        t = datetime.fromisoformat(depuis) if depuis else maintenant() - timedelta(days=7)
    except ValueError:
        raise HTTPException(400, "depuis : date ISO")
    if t.tzinfo is None:
        t = t.replace(tzinfo=timezone.utc)
    lignes = []
    q = (select(MessageBuddy, Groupe, Utilisateur).join(Groupe, Groupe.id == MessageBuddy.groupe_id)
         .join(Utilisateur, Utilisateur.id == MessageBuddy.par)
         .where(Groupe.nature == "support", MessageBuddy.cree_le >= t, MessageBuddy.supprime.is_(False))
         .order_by(MessageBuddy.cree_le).limit(1000))
    for m, g, u in s.execute(q).all():
        auteur = "Bud (réponse automatique)" if m.bud else buddies.fiche_support(u) + (" [Super User]" if u.super_user else "")
        corps = m.texte if m.nature == "texte" else f"[{m.nature}] {m.texte or ''}"
        if m.fichier_id:
            f = s.get(FichierBuddy, m.fichier_id)
            corps += f" [fichier {f.nom if f else '?'} {f.mime if f else ''} : /retours/fichier/{m.fichier_id}]"
        k = s.get(TicketSupport, m.id)
        sujet = f" · {k.nature} n° {k.numero} « {k.nom} »" if k and k.numero else ""
        lignes.append(f"{m.cree_le:%Y-%m-%d %H:%M} UTC · discussion {g.id} ({g.nom}) · message {m.id}{sujet} · {auteur} :\n{corps}")
    return "\n\n".join(lignes) or "(aucun retour)"


@app.get("/support/tri")
def contenu_a_analyser(jeton: str = "", s: Session = Depends(db)):
    """Pour le relais IA seulement : le message de support à analyser, avec le jeton à usage unique que le serveur
    vient de lui donner (support_tri.py). Sans jeton valable : rien."""
    c = support_tri.contenu(s, jeton)
    if c is None:
        raise HTTPException(404, "Not Found")
    return c


class NoteDeClaude(BaseModel):
    numero: int
    etat: str = Field(pattern="^(en_cours|corrige|a_tester|besoin_de_seb)$")
    texte: str = Field(min_length=1, max_length=4000)
    pr: str = Field(default="", max_length=200, pattern=r"^(https://github\.com/\S+)?$")
    pour_la_personne: str = Field(default="", max_length=600)


@app.post("/retours/note")
def noter_un_sujet(n: NoteDeClaude, x_journal_jeton: str = Header(""), s: Session = Depends(db)):
    """Pour Claude, avec le jeton des journaux (§7.44) : ce qu'il a trouvé ou corrigé sur un sujet numéroté. La note
    n'est lue que par le Super User ; `pour_la_personne`, s'il est rempli, est dit par Bud à ceux qui l'ont signalé."""
    jeton_ok(x_journal_jeton)
    qui = support_tri.noter(s, n.numero, n.etat, n.texte, n.pr, n.pour_la_personne)
    if qui is None:
        raise HTTPException(404, "Numéro inconnu")
    secouer_ceux(qui)
    return {"ok": True}


@app.get("/retours/sujets", response_class=PlainTextResponse)
def sujets_a_traiter(x_journal_jeton: str = Header(""), s: Session = Depends(db)):
    """Pour Claude, avec le jeton des journaux (§7.44) : chaque sujet numéroté, son état et ses messages."""
    jeton_ok(x_journal_jeton)
    return support_tri.a_traiter(s)


@app.get("/super/support/sujets")
def sujets_du_support(groupe: uuid.UUID, _u: Utilisateur = Depends(super_user_requis), s: Session = Depends(db)):
    """Super User : les messages numérotés d'une discussion de support et leurs notes techniques (§7.44)."""
    return support_tri.sujets(s, groupe)


@app.get("/retours/fichier/{fid}")
def fichier_retour(fid: uuid.UUID, x_journal_jeton: str = Header(""), s: Session = Depends(db)):
    """Une pièce jointe d'un retour (capture d'écran…), pour Claude, avec le jeton des journaux."""
    jeton_ok(x_journal_jeton)
    from modeles import FichierBuddy, MessageBuddy
    m = s.scalar(select(MessageBuddy).join(Groupe, Groupe.id == MessageBuddy.groupe_id)
                 .where(MessageBuddy.fichier_id == fid, Groupe.nature == "support").limit(1))
    f = s.get(FichierBuddy, fid)
    chemin = os.path.join(buddies.DOSSIER_FICHIERS, str(fid))
    if m is None or f is None or not os.path.exists(chemin):
        raise HTTPException(404, "Not Found")
    return FileResponse(chemin, media_type=f.mime or "application/octet-stream")


@app.get("/invitations/{code}")
def invitation(code: str, s: Session = Depends(db)):
    a = buddies.apercu_invitation(s, code)
    if a is None:
        raise HTTPException(404, "Invitation inconnue ou expirée")
    return a


SITE = os.environ.get("SITE_PUBLIC", "https://mountainbuddies.silvaplana.cloud")


@app.get("/i", response_class=HTMLResponse)
def lien_invitation(c: str = "", p: str = "", s: Session = Depends(db)):
    """Le lien d'invitation (Seb, 27/11, §7.29). WhatsApp, SMS… lisent ici le titre et l'image de l'aperçu
    (« Seb t'invite dans … ») ; le navigateur part aussitôt sur la page principale, qui montre l'invitation."""
    code = c
    a = buddies.apercu_invitation(s, code, p)
    titre = "Mountain Buddies"
    texte = "La carte magique dans ta poche, même sans réseau, pour préparer, vivre et revivre tes sorties outdoor avec tes buddies."
    image = f"""<meta property="og:image" content="{SITE}/img/logo.png"><meta property="og:image:width" content="512"><meta property="og:image:height" content="512">"""
    if a and a.get("planning"):
        # Un planning partagé n'est pas une invitation : pas de « t'invite », pas de grand logo (Seb, 27/11).
        titre = f"Planning « {a['planning']} » · {a['groupe']}"
        texte, image = f"{a['par']} te propose ses dates : dis quand tu es dispo.", ""
    elif a:
        titre = f"{a['par']} t'invite {'à' if a.get('sortie') else 'dans'} « {a['groupe']} »"
    cible = f"{SITE}/?c={quote(code)}" + (f"&p={quote(p)}" if p else "")
    t, c, texte = escape(titre), escape(cible), escape(texte)
    return f"""<!doctype html><html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>{t}</title>
<meta property="og:title" content="{t}"><meta property="og:description" content="{texte}">
{image}
<meta property="og:url" content="{c}"><meta property="og:type" content="website"><meta property="og:site_name" content="Mountain Buddies">
<meta http-equiv="refresh" content="0;url={c}"></head>
<body><script>location.replace({json.dumps(cible)})</script><a href="{c}">{t}</a></body></html>"""


# ------------------------------------------------------------------ ⭐ étoiles et avis des itinéraires (Seb, 4/12)

@app.put("/notes/{cle:path}")
def noter_itineraire(cle: str, corps: dict, j: dict = Depends(jeton_requis), s: Session = Depends(db)):
    """Ma note (1 à 5) d'un itinéraire et mon avis écrit facultatif ; une nouvelle remplace l'ancienne."""
    u = utilisateur(s, j)
    refus(lambda: notes_itineraires.noter(s, u, cle, corps.get("note"), corps.get("avis", "")))
    s.commit()
    return {"ok": True}


@app.post("/notes")
def notes_itineraires_(corps: dict, j: dict = Depends(jeton_requis), s: Session = Depends(db)):
    """Notes des itinéraires d'une liste (300 au plus) ; pour un seul itinéraire, aussi ses avis écrits."""
    u = utilisateur(s, j)
    return refus(lambda: notes_itineraires.notes(s, u, corps.get("cles", [])))


# ------------------------------------------------------------------ 🔗 partager l'album d'une sortie (§7.38)

@app.post("/buddies/sorties/{sid}/lien-album")
def lien_album(sid: str, j: dict = Depends(jeton_requis), s: Session = Depends(db)):
    """Mon lien vers l'album de cette sortie (créé au premier partage, le même ensuite)."""
    u = utilisateur(s, j)
    code = refus(lambda: albums_partages.lien(s, u, sid))
    s.commit()
    return {"code": code, "lien": f"{SITE}/api/a/{code}"}


@app.delete("/buddies/sorties/{sid}/lien-album")
def arreter_lien_album(sid: str, j: dict = Depends(jeton_requis), s: Session = Depends(db)):
    """« Arrêter le lien » : plus personne n'ouvre l'album par un lien (les messages « album » non plus)."""
    u = utilisateur(s, j)
    n = refus(lambda: albums_partages.arreter(s, u, sid))
    s.commit()
    return {"arretes": n}


@app.get("/a/{code}/infos")
def album_infos(code: str, s: Session = Depends(db)):
    """Ce que montre un message « album » : nom, dates, qui partage, les photos."""
    a = albums_partages.infos(s, code)
    if a is None:
        raise HTTPException(404, "Ce lien ne marche plus")
    return a


@app.get("/a/{code}/photos/{pid}/{taille}")
def album_photo(code: str, pid: str, taille: str, s: Session = Depends(db)):
    chemin = albums_partages.fichier(s, code, pid, taille)
    if chemin is None:
        raise HTTPException(404, "Photo inconnue")
    return FileResponse(chemin, media_type="image/jpeg", headers={"Cache-Control": "public, max-age=86400"})


@app.get("/a/{code}", response_class=HTMLResponse)
def album_page(code: str, s: Session = Depends(db)):
    """🔗 La page de l'album (Seb, 3/12) : qui a le lien voit les photos, sans compte. WhatsApp, SMS… y lisent l'aperçu."""
    a = albums_partages.infos(s, code)
    tete = """<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="icon" href="/img/logo.png"><style>
:root{--bg:#e2e9ef;--fg:#16222f;--muted:#34475b;--accent:#3e5368}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:17px/1.4 system-ui,-apple-system,Roboto,sans-serif}
header{display:flex;align-items:center;gap:10px;padding:14px 16px 0;font-weight:700;color:var(--accent)}header img{width:34px;height:34px;border-radius:9px}
h1{margin:8px 16px 0;font-size:26px}.m{margin:2px 16px 12px;color:var(--muted)}
.g{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:4px;padding:0 4px 150px}
.g img{width:100%;aspect-ratio:1;object-fit:cover;display:block;cursor:pointer;background:#cfd8e0}
.bas{position:fixed;left:0;right:0;bottom:0;padding:14px 16px 20px;background:linear-gradient(rgba(226,233,239,0),var(--bg) 35%);text-align:center}
.btn{display:block;max-width:420px;margin:0 auto;height:54px;line-height:54px;border-radius:27px;background:var(--accent);color:#fff;font-weight:700;font-size:18px;text-decoration:none}
.petit{margin-top:8px;color:var(--muted);font-size:15px}.petit a{color:var(--muted)}
#v{position:fixed;inset:0;background:#000;display:none;align-items:center;justify-content:center;z-index:2}#v img{max-width:100%;max-height:100%}
#v button{position:absolute;background:rgba(255,255,255,.15);color:#fff;border:0;width:56px;height:56px;border-radius:28px;font-size:28px}
.vide{margin:40px 16px;text-align:center;color:var(--muted)}</style>"""
    if a is None:
        return HTMLResponse(f"""<!doctype html><html lang="fr"><head>{tete}<title>Mountain Buddies</title></head><body>
<header><img src="/img/logo.png" alt="">Mountain Buddies</header><p class="vide">Ce lien vers un album ne marche plus : il a été arrêté.</p>
<div class="bas"><a class="btn" href="{SITE}/">Découvrir Mountain Buddies</a></div></body></html>""", status_code=404)
    base = f"{SITE}/api/a/{a['code']}"
    n = len(a["photos"])
    titre = escape(f"{a['nom']} · album de {a['par']}" if a["par"] else a["nom"])
    texte = escape(f"{n} photo{'s' if n > 1 else ''} · {a['dates']}")
    image = f'<meta property="og:image" content="{base}/photos/{a["photos"][0]}/grande">' if a["photos"] else ""
    rel = a["code"]  # la page est à …/a/<code> : chemins relatifs, justes derrière n'importe quel domaine
    vignettes = "".join(f'<img loading="lazy" src="{rel}/photos/{p}/petite" data-i="{i}" alt="">' for i, p in enumerate(a["photos"]))
    ouvrir = f"fr.assomoutain.rando://album?s={quote(a['sortie'])}&c={quote(a['code'])}"
    return f"""<!doctype html><html lang="fr"><head>{tete}<title>{titre}</title>
<meta property="og:title" content="{titre}"><meta property="og:description" content="{texte}">{image}
<meta property="og:url" content="{base}"><meta property="og:type" content="website"><meta property="og:site_name" content="Mountain Buddies"></head>
<body><header><img src="/img/logo.png" alt="">Mountain Buddies</header>
<h1>{escape(a['nom'])}</h1><div class="m">{('Album de ' + escape(a['par']) + ' · ') if a['par'] else ''}{texte}</div>
<div class="g">{vignettes or '<p class="vide">Pas encore de photo.</p>'}</div>
<div class="bas"><a class="btn" id="o" href="{escape(ouvrir)}">Ouvrir dans Mountain Buddies</a>
<div class="petit">Pas encore l'appli ? <a href="{SITE}/">L'installer</a></div></div>
<div id="v"><img alt=""><button style="top:14px;right:14px" aria-label="Fermer">✕</button>
<button style="left:8px;top:50%" aria-label="Photo d'avant">‹</button><button style="right:8px;top:50%" aria-label="Photo d'après">›</button></div>
<script>
const P={json.dumps(a["photos"])},B={json.dumps(rel)},v=document.getElementById('v'),im=v.querySelector('img'),[x,av,ap]=v.querySelectorAll('button');let i=0;
// L'appli n'existe que sur Android : ailleurs, le bouton mène au site.
if(!/Android/i.test(navigator.userAgent)){{const o=document.getElementById('o');o.textContent='Découvrir Mountain Buddies';o.href={json.dumps(SITE + "/")};}}
const montre=k=>{{i=(k+P.length)%P.length;im.src=B+'/photos/'+P[i]+'/grande';v.style.display='flex';}};
document.querySelectorAll('.g img').forEach(e=>e.onclick=()=>montre(+e.dataset.i));
const h=location.hash.match(/p=([A-Za-z0-9_-]+)/);if(h&&P.indexOf(h[1])>=0)montre(P.indexOf(h[1]));
x.onclick=()=>v.style.display='none';av.onclick=()=>montre(i-1);ap.onclick=()=>montre(i+1);
let t0=null;v.addEventListener('touchstart',e=>t0=e.touches[0].clientX);v.addEventListener('touchend',e=>{{if(t0==null)return;const d=e.changedTouches[0].clientX-t0;if(Math.abs(d)>50)montre(i+(d<0?1:-1));t0=null;}});
</script></body></html>"""



# Carte « Soleil » (Seb, 5/12) : tuiles calculées une fois sur le VPS par soleil.py, par mesure (énergie, durée) et
# par mois. Absente (plaine, mer, pas calculée) : 204, le téléphone ne redemande pas avant un jour.
DOSSIER_SOLEIL = os.path.join(os.environ.get("COMPTES_DOSSIER", "/data"), "soleil")


@app.get("/soleil/{mesure}/{mois}/{z}/{x}/{y}.png")
def tuile_soleil(mesure: str, mois: int, z: int, x: int, y: int):
    if mesure not in ("energie", "duree") or not 1 <= mois <= 12:
        raise HTTPException(404, "Inconnu")
    chemin = os.path.join(DOSSIER_SOLEIL, mesure, f"{mois:02d}", str(z), str(x), f"{y}.png")
    if not os.path.isfile(chemin):
        return Response(status_code=204, headers={"Cache-Control": "public, max-age=86400"})
    return FileResponse(chemin, media_type="image/png", headers={"Cache-Control": "public, max-age=604800"})

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000, proxy_headers=True, forwarded_allow_ips="*")
