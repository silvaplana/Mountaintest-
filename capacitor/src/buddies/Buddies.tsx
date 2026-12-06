import { ouvrirFluxEvenements } from './evenements';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useColonneCentree } from '../colonneCentree';
import { choisirNiveau, faconIcones, iconesAGauche, niveauIcones, nouvellesIcones, type Niveau } from '../doigt';
import { Joystick, type Zone } from '../Joystick';
import type { Map as MlMap } from 'maplibre-gl';
import { App as CapApp } from '@capacitor/app';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { useSheet } from '../useSheet';
import { PencilIcon, TrashIcon } from '../icones';
import { noterOuvert } from './recents';
import { enBas, useCoulisse } from './coulisse';
import { TracesAssociees } from './Associer';
import qrcode from 'qrcode-generator';
import { API_URL, connecte, lire as lireCompte, initialesDe, nomAffiche, SCHEMA } from '../compte/auth';
import { useCompte } from '../Account';
import { BlockIcon, FlagIcon, Signaler, Signalements } from './Moderation';
import type { ConversationNotif } from './notifs';
import { Albums, BoutonDeposer, Image as PhotoImage, PhotosSurCarte, UnAlbum } from './Album';
import { PartageAlbum } from './PartageAlbum';
import { ACTIVITY_ICON, loadActivity, type Activity } from '../activity';
import { BuddyCount, Comptes, NouveauCount, NouveauCountSortie, sortieDuCount, sortiesAvecCount, UneDepense } from './BuddyCount';
import { EcrireCarnet, UnCarnet } from './Carnet';
import { choixPhotos } from './carnet';
import { adresse as adresseAlbum } from './album';
import { euros } from './count';
import { HebergementsSurCarte, OuOnDort, prixHebergement, proposer } from './Hebergements';
import type { Lodging } from '../Lodging';
import { BandePositions, nombreVisibles, PositionsSurCarte, useReperes, VoitureRouteIcon } from './Positions';
import { Utilisateurs } from './Utilisateurs';
import { SuperActus } from './SuperActus';
import { SuperReglages } from './SuperReglages';
import { SuperMessage } from './SuperMessage';
import { Conversation, Conversations, CONV_BUD, NouvelleDiscussion, PointSurCarte, SousTitre, usePseudo, type PointCarte } from './Messages';
import { apercu, fil } from './messages';
import { appelEnCours, appeler, appelerAuTelephone, faconAppel, proposerMaCarte, siCarteAbsente, transportCarte, type Dest, type Sonnerie } from './appel';
import { useAppel } from './Appel';
import { AppelerQui, noterAppel } from './AppelerQui';
import { pendant } from './positions';
import { ARemplir, MesDispos, NouveauPlanning, Plannings, UnPlanning } from './Planning';
import {
  aDeux, visageEquipe, accepterDemande, annulerInvitation, renvoyerMail, appliquer, aujourdhui, autreDuDuo, demandesSupport, nomDiscussion, superUser, changerCount, creerCount, mesCounts, creerGroupe, creerSortie, estAdmin, estAdminPrincipal, inviter, joursAvant, lien, lire, marquerVu, nommerAdmin, retirerAdmin, transmettre, nonLus, messagesNonLus,
  inviterSortie, invitationsRecues, refuserInvitation, contacts, supprimerGroupe, bloquer, debloquer, dejaPartagee, donnerScan25, estBloque, nouveauCode, ouvrirDuo, partagerTrace, prochaine, quitter, rejoindre, rejointsEnAttente, remettreSortie, renommerGroupe, renommerSortie, changerActiviteSortie, retirer, supprimerSortie, suivre, synchroniser, envoyerAttente, envoyerMessage, vue as vueSorties,
  type Buddy, type Canal, type Etat, type Groupe, type Invitation, type NouvelleInvitation, type Planning, type Sortie, type TraceBuddy,
} from './store';
import { relireAppareil } from './appareil';
import { CroixFermer } from '../CroixFermer';

/**
 * Buddies (spec/buddies.md) : la liste façon WhatsApp (écran 2), un groupe (3), nouveau groupe et
 * invitations (20), nouvelle sortie (21), le bandeau d'une sortie sur la carte (4) et le panneau de
 * partage (22). Mêmes écrans côté Kotlin (BuddiesPanel.kt, SharePanel.kt).
 */

export const Natif = registerPlugin<{
  pickContact(): Promise<{ nom: string; telephone: string }>;
  /** 🎤 Dictée dans l'appli (SpeechRecognizer d'Android, sans sa fenêtre) : phrases en cours et finies, niveau du son. */
  /** continu : on n'arrête pas après deux silences (messagerie, comme Claude : on finit par la flèche). */
  ecouter(o?: { continu?: boolean }): Promise<void>;
  arreterEcoute(): Promise<void>;
  /** Ouvre un fichier du cache de l'appli avec l'appli du téléphone (PDF…). */
  ouvrirFichier(o: { chemin: string; mime: string }): Promise<void>;
  addListener(e: 'dictee', f: (x: { texte: string; fini: boolean }) => void): Promise<{ remove: () => Promise<void> }>;
  addListener(e: 'dicteeNiveau', f: (x: { niveau: number }) => void): Promise<{ remove: () => Promise<void> }>;
  addListener(e: 'dicteeFin', f: (x: { erreur?: number }) => void): Promise<{ remove: () => Promise<void> }>;
  partager(o: { titre: string; texte: string }): Promise<void>;
  /** Le texte du presse-papiers (invitation copiée par la page avant le téléchargement, §7.29). */
  pressePapiers(): Promise<{ texte?: string }>;
  /** Partage un fichier du cache de l'appli (film du survol 3D) : WhatsApp, mail… */
  partagerFichier(o: { chemin: string; mime: string; titre: string }): Promise<void>;
  /** ⬇ Copie un film du cache dans la galerie (Movies/Mountain Buddies) ; rend le dossier à montrer. */
  enregistrerFilm(o: { chemin: string; nom: string; mime: string }): Promise<{ dossier: string }>;
  sms(o: { numero: string; texte: string }): Promise<void>;
  mail(o: { adresse: string; sujet: string; texte: string }): Promise<void>;
  /** 📍 Service de position (EpingleService.java) : une position toutes les 5 minutes jusqu'à `jusqu` (ms). */
  /** `jeton`, `url` : le service envoie lui-même chaque position au serveur (Seb, 6/12 : Samsung endort la WebView). */
  epingler(o: { jusqu: number; jeton?: string; url?: string }): Promise<void>;
  relever(): Promise<void>;
  derniere(): Promise<{ position?: PositionNative }>;
  addListener(e: 'position', f: (p: PositionNative) => void): Promise<{ remove: () => Promise<void> }>;
  /** 📞 Sonnerie appli fermée (AppelService.java, Firebase) : le jeton de ce téléphone, l'appel qui a ouvert l'appli. */
  jetonPush(): Promise<{ jeton: string }>;
  arreterSonnerie(): Promise<void>;
  /** 📞 Appel vocal en cours : le micro reste ouvert écran verrouillé (MicroService.java). */
  enAppel(o: { on: boolean }): Promise<void>;
  appelEnAttente(): Promise<{ appel?: Sonnerie & { action?: string } }>;
  addListener(e: 'appel', f: (s: Sonnerie & { action?: string }) => void): Promise<{ remove: () => Promise<void> }>;
  addListener(e: 'finAppel', f: (x: { appel: string }) => void): Promise<{ remove: () => Promise<void> }>;
  /** 🔔 Nouveaux messages (MessagesNotif.java) : la conversation dont la notification a ouvert l'appli ; l'effacer. */
  conversationEnAttente(): Promise<{ conversation?: ConversationNotif }>;
  /** Ce qui est arrivé appli fermée (MessagesNotif.java), pour la fenêtre d'explication ; la liste se vide. */
  notifsAExpliquer(): Promise<{ liste: { titre: string; ligne: string }[] }>;
  effacerNotif(o: { cle: string }): Promise<void>;
  addListener(e: 'ouvrirConversation', f: (c: ConversationNotif) => void): Promise<{ remove: () => Promise<void> }>;
  addListener(e: 'message', f: (x: { cle: string }) => void): Promise<{ remove: () => Promise<void> }>;
  /** 🗺 La carte partagée dont la notification a ouvert l'appli (une fois). */
  carteEnAttente(): Promise<{ carte?: PropositionCarte }>;
  /** 🗺 Carte partagée reçue appli à l'écran (AppelService.java), ou notification touchée : la proposer dans l'appli. */
  addListener(e: 'carte', f: (p: PropositionCarte) => void): Promise<{ remove: () => Promise<void> }>;
}>('Buddies');
/** Une carte partagée : `type` carte (messagerie, `message` à suivre) ou carte_appel (pendant l'appel `appel`). */
export type PropositionCarte = { type: string; titre?: string; ligne?: string; de?: string; nom?: string; cle?: string; message?: string; appel?: string; groupe?: string; sortie?: string };
export type PositionNative = { lat: number; lon: number; alt?: number; t: number };

export function useBuddies(): Etat {
  const [e, setE] = useState<Etat>(lire);
  useEffect(() => suivre(setE), []);
  return e;
}

/**
 * Liens d'invitation (fr.assomoutain.rando://rejoindre?c=…) et synchro : au démarrage, au retour du réseau,
 * quand l'appli revient au premier plan. À brancher une fois.
 */
export function ecouterBuddies(onToast: (m: string) => void, onOuvrir: (planning?: string) => void, onAlbum?: (sortie: Sortie) => void) {
  const sync = () => { if (connecte()) void synchroniser().then((r) => r.forEach(onToast)).catch(() => undefined); };
  const traiter = (url: string) => {
    // 🔗 Lien d'application (§7.29) : le lien d'invitation lui-même ouvre l'appli.
    if (url.startsWith('https://mountainbuddies.silvaplana.cloud/api/i?')) url = `${SCHEMA}://rejoindre?${url.split('?')[1]}`;
    // 🔗 « Ouvrir dans Mountain Buddies » de la page d'un album (§7.38) : son album si je suis de la sortie, sinon sa page.
    if (url.startsWith(`${SCHEMA}://album`)) {
      const q = new URL(url.replace(/^[a-z.]+:\/\//, 'https://x/')).searchParams;
      const x = lire().sorties.find((s) => s.id === q.get('s'));
      if (x && onAlbum) onAlbum(x);
      else if (q.get('c')) { onToast('Tu n’es pas de cette sortie : l’album s’ouvre dans le navigateur'); window.open(`${API_URL}/a/${q.get('c')}`, '_system'); }
      return;
    }
    if (!url.startsWith(`${SCHEMA}://rejoindre`)) return;
    const q = new URL(url.replace(/^[a-z.]+:\/\//, 'https://x/')).searchParams;
    const code = q.get('c') ?? '';
    // 📅 Lien d'un planning (§7.28) : on entre dans le groupe si besoin (rien si on y est déjà), puis le planning s'ouvre.
    const planning = q.get('p') ?? undefined;
    onOuvrir(planning);
    if (!connecte()) {
      rejoindre(code);
      onToast(planning ? 'Connecte-toi (👤) pour voir le planning' : 'Connecte-toi (👤) pour entrer dans le groupe');
      return;
    }
    // Déjà dans le groupe (Seb, 27/11 : après une réinstallation, par exemple) : on le dit, plutôt que « tu entres ».
    const groupeDuCode = () => appliquer(lire()).find((g) => g.invitations.some((i) => i.code === code));
    void (async () => {
      await synchroniser().catch(() => undefined);
      const deja = groupeDuCode();
      if (deja) { if (!planning) onToast(`${nomAffiche()}, tu es déjà dans « ${deja.nom} »`); return; }
      rejoindre(code);
      await envoyerAttente();
      if (planning) return;
      const g = groupeDuCode();
      const demande = (lire().demandes ?? []).length > 0 && !g;
      onToast(g ? `Bienvenue dans « ${g.nom} »` : demande ? 'Demande envoyée : un admin doit l’accepter' : 'Invitation reçue : tu entres dans le groupe');
    })();
  };
  const subs: Promise<{ remove: () => Promise<void> }>[] = [];
  // Version web (ordinateur, iPhone) : rejoindre.html renvoie sur …/app/?rejoindre=CODE.
  const web = new URLSearchParams(window.location.search).get('rejoindre');
  const webPlanning = new URLSearchParams(window.location.search).get('planning');
  if (!Capacitor.isNativePlatform() && web) {
    const u = new URL(window.location.href);
    u.searchParams.delete('rejoindre'); u.searchParams.delete('planning');
    window.history.replaceState(null, '', u.toString());
    traiter(`${SCHEMA}://rejoindre?c=${encodeURIComponent(web)}${webPlanning ? `&p=${encodeURIComponent(webPlanning)}` : ''}`);
  }
  // Première ouverture après une installation depuis la page d'invitation (Seb, 27/11) : « Télécharger l'appli » a
  // copié le lien ; l'appli le retrouve et fait entrer dans le groupe sans revenir sur la page. Une seule fois.
  if (Capacitor.isNativePlatform()) {
    let vu = true;
    try { vu = !!localStorage.getItem('invitation-presse-papiers'); localStorage.setItem('invitation-presse-papiers', '1'); } catch { /* rien */ }
    if (!vu) void Natif.pressePapiers().then(({ texte }) => {
      const m = /mountainbuddies\.silvaplana\.cloud\/api\/i\?c=([A-Za-z0-9_-]{16,32})(?:&p=([A-Za-z0-9-]+))?/.exec(texte ?? '');
      if (m) traiter(`${SCHEMA}://rejoindre?c=${m[1]}${m[2] ? `&p=${m[2]}` : ''}`);
    }).catch(() => undefined);
  }
  if (Capacitor.isNativePlatform()) {
    subs.push(CapApp.addListener('appUrlOpen', ({ url }) => traiter(url)));
    void CapApp.getLaunchUrl().then((r) => { if (r?.url) traiter(r.url); }).catch(() => undefined);
  }
  const visible = () => { if (document.visibilityState === 'visible') sync(); };
  sync();
  // Un événement du serveur à chaque changement chez un buddy (comme la messagerie d'AppBase) : synchro tout de suite.
  const fermerFlux = ouvrirFluxEvenements(sync);
  window.addEventListener('online', sync);
  document.addEventListener('visibilitychange', visible);
  return () => {
    fermerFlux();
    window.removeEventListener('online', sync); document.removeEventListener('visibilitychange', visible);
    subs.forEach((s) => void s.then((x) => x.remove()));
  };
}

// ------------------------------------------------------------------ petits morceaux

const COULEURS = ['#2f6f4f', '#3f6fb5', '#8a4fb0', '#c9862b', '#2c8c8c', '#b5534a'];
export const couleur = (id: string) => COULEURS[[...id].reduce((n, c) => n + c.charCodeAt(0), 0) % COULEURS.length];

export function Visage({ b, taille = 34 }: { b: { id: string; pseudo?: string; nom?: string; photo: string | null; initiales?: string }; taille?: number }) {
  const nom = b.pseudo ?? b.nom ?? '?';
  // « SR » pour Sébastien Richard (prénom et nom du profil), sinon les mots du pseudo (Seb, 27/11 : « S » ne suffit pas).
  const ini = b.initiales || initialesDe(nom);
  // Une photo qui ne se charge pas (Seb, 27/11 : rond cassé) laisse place à l'initiale. Les photos Google refusent
  // souvent l'affichage quand la page dit d'où elle vient : on ne le dit pas.
  const [casse, setCasse] = useState<string | null>(null);
  return <span className="bd-visage" style={{ width: taille, height: taille, fontSize: taille * (ini.length > 1 ? 0.38 : 0.45), background: couleur(b.id) }}>
    {b.photo && casse !== b.photo ? <img src={b.photo} alt="" referrerPolicy="no-referrer" onError={() => setCasse(b.photo)} /> : ini}</span>;
}

function quand(iso: string) {
  const d = new Date(iso), auj = new Date();
  if (!d.getTime()) return '';
  if (d.toDateString() === auj.toDateString()) return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const hier = new Date(auj); hier.setDate(auj.getDate() - 1);
  if (d.toDateString() === hier.toDateString()) return 'hier';
  if (auj.getTime() - d.getTime() < 6 * 86400e3) return d.toLocaleDateString('fr-FR', { weekday: 'short' });
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
}

function resume(g: Groupe) {
  const n = g.invitations.filter((i) => i.canal !== 'qr').length;
  return `${g.membres.length} ${g.membres.length > 1 ? 'buddies' : 'buddy'}${n ? ` · ${n} invitation${n > 1 ? 's' : ''} envoyée${n > 1 ? 's' : ''}` : ''}`;
}

const CANAL: Record<Canal, string> = { sms: 'SMS envoyé', contacts: 'SMS envoyé', mail: 'mail envoyé', qr: 'QR code', lien: 'lien envoyé', buddy: 'invité dans l’appli' };

/** Sous une invitation : par mail, c'est le serveur qui l'envoie (Brevo) ; « Renvoyer » s'il n'est pas parti. */
function EtatInvitation({ i }: { i: Invitation }) {
  if (i.canal !== 'mail') return <small className="bd-etat">{i.attente ? '🕓 ' : ''}{CANAL[i.canal]}</small>;
  if (i.attente) return <small className="bd-etat">🕓 mail en attente de réseau</small>;
  if (i.mail === 'erreur') return <small className="bd-etat bd-erreur">⚠ mail non parti · <button className="bd-lien" onClick={() => renvoyerMail(i.id)}>Renvoyer</button></small>;
  return <small className="bd-etat">{i.mail === 'envoye' ? '✉️ mail envoyé' : '🕓 mail en cours d’envoi'}</small>;
}

/** Photo choisie dans la galerie, réduite à 256 px (JPEG en data: URL, comme la photo du profil). */
export function reduire(f: File): Promise<string> {
  return new Promise((ok, ko) => {
    const img = new Image();
    img.onload = () => {
      const t = 256, s = Math.min(img.width, img.height);
      const c = document.createElement('canvas'); c.width = t; c.height = t;
      c.getContext('2d')!.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, t, t);
      URL.revokeObjectURL(img.src);
      ok(c.toDataURL('image/jpeg', 0.8));
    };
    img.onerror = ko;
    img.src = URL.createObjectURL(f);
  });
}

/**
 * 🗺 Partager ma carte avec un groupe, une sortie ou un buddy (Seb, 27/11 : l'icône sous la loupe, sans appel ni
 * message à écrire). Hors appel : un message « carte » part dans la conversation (« Seb veut te montrer sa carte »,
 * Suivre) et une salle muette s'ouvre ; les autres reçoivent la proposition.
 */
export function partagerMaCarteAvec(dest: Dest, nom: string, onToast: (m: string) => void) {
  void proposerMaCarte(dest, nom, async () => {
    // Le texte dit par où passe la carte (choix provisoire du Super User, Seb 29/11) : ceux qui suivent prennent le même chemin.
    const m = envoyerMessage(dest, { nature: 'carte', texte: transportCarte() === 'sse' ? 'sse' : '' });
    await synchroniser();
    return m;
  }).then(() => onToast(`Ta carte est montrée à ${nom}`)).catch((err: Error) => onToast(err.message || 'Impossible de montrer ta carte'));
}

/** 📞 Appeler toute la bande (ou rejoindre l'appel déjà en cours) ; la barre d'appel s'affiche sur la carte. */
function appelerBande(dest: Dest, nom: string, onToast: (m: string) => void) {
  if (appelEnCours() && !appelEnCours()!.muette) { onToast('Tu es déjà en appel'); return; }
  noterAppel(dest.sortie ? `s:${dest.sortie}` : `g:${dest.groupe}`);
  void appeler(dest, nom).catch((e: Error) => onToast(e.message || 'Appel impossible'));
}

/** « Appel en cours » : rejoindre un appel de la bande (sur iPhone et sans sonnerie, c'est par là qu'on entre). */
function LigneAppel({ dest, nom, onToast }: { dest: Dest; nom: string; onToast: (m: string) => void }) {
  const e = useBuddies();
  const a = (e.appels ?? []).find((x) => !x.fini && (dest.sortie ? x.sortie === dest.sortie : x.groupe === dest.groupe));
  if (!a || (appelEnCours() && !appelEnCours()!.muette) || a.en_ligne.includes(e.moi ?? '')) return null;
  return <button className="bd-ligne bd-pos-acces ap-rejoindre" onClick={() => appelerBande(dest, nom, onToast)}>
    <span className="bd-icone">📞</span>
    <span className="bd-texte"><b>Appel en cours · rejoindre</b><small>{a.en_ligne.length} en ligne</small></span>
    <span className="bd-fleche">›</span>
  </button>;
}

/**
 * Colonne d'icônes à droite (spec §3.3). Ce qui n'est pas encore construit le dit simplement.
 * Rétractable (Seb, 26/11) : ✕ toujours en haut, dessous une flèche horizontale qui fait sortir les icônes du bord (droit, ou gauche si les icônes sont à gauche) puis les range.
 */
/** ✕ et retour du téléphone (Seb, 26/11) : l'écran d'avant (le ‹ caché de l'écran ouvert ; le dernier de la page, pour
 * qu'une visionneuse ouverte par-dessus passe avant), et depuis la liste, la carte. */
function retourOuFermer(fermer: () => void) {
  const retour = [...document.querySelectorAll<HTMLButtonElement>('.buddies [aria-label="Retour"]')].pop();
  if (retour) retour.click(); else fermer();
}

function Colonne({ onClose, onToast, onExpenses, onLodging, onTravel, onAccount, onPlanning, onAlbum, onMessages, onAppel, onSuperUser, onBandeau, plein }: {
  /** Un groupe, une sortie ou un album ouvert : les icônes se rangent à droite (Seb, 3/12). */
  plein?: boolean;
  onSuperUser?: () => void; onBandeau?: () => void; onClose: () => void; onToast: (m: string) => void; onExpenses: () => void; onLodging: () => void; onTravel: () => void; onAccount: () => void; onPlanning?: () => void; onAlbum?: () => void; onMessages?: () => void;
  onAppel?: () => void;
}) {
  const e = useBuddies();
  // Nouvelles icônes (au trait) ou anciennes (émojis), au choix dans 👤 Mon compte ; anciennes par défaut (Seb, 26/11).
  const [neuves, setNeuves] = useState(nouvellesIcones);
  useEffect(() => { const f = () => setNeuves(nouvellesIcones()); window.addEventListener('nouvellesIcones', f); return () => window.removeEventListener('nouvellesIcones', f); }, []);
  const ic = (d: string, emoji: string) => (neuves ? trait(d) : emoji);
  // Nouvelles : pastilles de couleur, dessin blanc (Seb, 26/11, version D de la maquette colonne-chaleureuse).
  const c = (couleur: string) => (neuves ? { style: { '--c': couleur } as React.CSSProperties } : {});
  // Dépliée par défaut ; repliée, l'appli s'en souvient pour la prochaine fois (Seb, 26/11).
  const [ouverte, setOuverteEtat] = useState(() => { try { return localStorage.getItem('buddiesIcones') !== '0'; } catch { return true; } });
  const setOuverte = (o: boolean) => { setOuverteEtat(o); try { localStorage.setItem('buddiesIcones', o ? '1' : '0'); } catch { /* ignoré */ } };
  // Plein écran (Seb, 3/12) : en ouvrant un groupe, une sortie ou un album, les icônes se rangent à droite ; on peut les
  // redemander (joystick ou flèche) ; en revenant, la colonne retrouve son état d'avant.
  const avant = useRef<boolean | null>(null);
  useEffect(() => {
    if (plein) { avant.current = ouverte; setOuverteEtat(false); }
    else if (avant.current !== null) { setOuverte(avant.current); avant.current = null; }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plein]);
  // Joystick (Seb, 30/11, maquette captures/joystick/buddies/) : mêmes gestes que sur la carte, et en bas Messages.
  // Marches : rangée, icônes, icônes + mots ; les mots sont la marche 2 de la carte, communs aux deux colonnes.
  const [facon, setFacon] = useState(faconIcones);
  useEffect(() => { const f = () => setFacon(faconIcones()); window.addEventListener('faconIcones', f); return () => window.removeEventListener('faconIcones', f); }, []);
  const joy = facon === 'joystick';
  const pousser = (z: Zone) => {
    if (z === 'haut') { retourOuFermer(onClose); return; }
    if (z === 'bas') { (onMessages ?? (() => onToast('Connecte-toi (👤) pour écrire à tes buddies')))(); return; }
    const plus = (z === 'gauche') !== iconesAGauche(), n = niveauIcones();
    if (plus) { if (!ouverte) setOuverte(true); else if (n < 2) choisirNiveau(2); }
    else if (ouverte && n === 2) choisirNiveau(1 as Niveau);
    else setOuverte(false);
  };
  // Appui long sur Ma position : l'écran des buddies visibles et du choix des groupes.
  const appui = useRef<{ t?: number; long?: boolean }>({});
  /** Appui long (550 ms) : `long` est lancé, et le toucher qui suit ne fait rien d'autre. */
  const appuiLong = (long: () => void) => ({
    onPointerDown: () => { appui.current.long = false; clearTimeout(appui.current.t); appui.current.t = window.setTimeout(() => { appui.current.long = true; long(); }, 550); },
    onPointerUp: () => clearTimeout(appui.current.t), onPointerLeave: () => clearTimeout(appui.current.t),
    onContextMenu: (ev: React.MouseEvent) => ev.preventDefault(),
  });
  // Aide (Seb, 26/11) : appui long sur la flèche, une bulle à côté de chaque icône, comme sur la carte.
  const [aide, setAide] = useState(false);
  // Centrée à mi-hauteur, à la même hauteur que la colonne de la carte (Seb, 5/12).
  const colonneRef = useRef<HTMLDivElement>(null);
  useColonneCentree(colonneRef);
  // Rangée : ✕ et la flèche en haut, l’un au-dessus de l’autre, et l'écran prend toute la largeur ; ouverte, la colonne
  // glisse et l'écran se resserre à côté d'elle (Seb, 26/11).
  return <>
  {aide && <div className="bd-aide-voile" onClick={() => setAide(false)}><p>Touche n'importe où pour fermer l'aide</p></div>}
  <div ref={colonneRef} className={`bd-colonne${ouverte || aide ? '' : ' rangee'}${aide ? ' aide' : ''}${joy ? ' joy' : ''}`}>
    <div className="bd-col-haut">
    {joy ? <Joystick nomBas="Messages" help={aide} onAide={() => setAide(true)} onFermerAide={() => setAide(false)} onZone={pousser}
      bas={<>{ic(BULLE, '💬')}{messagesNonLus(e) > 0 && <span className="nb-dot">{messagesNonLus(e)}</span>}</>} /> : <>
    {/* ✕ et flèche toujours en haut à droite, sur tous les écrans (Seb, 26/11). */}
    <button onClick={() => retourOuFermer(onClose)} aria-label="Fermer" data-help="Fermer">✕</button>
    <button className={`bd-col-fleche${ouverte || aide ? ' ouverte' : ''}`} {...appuiLong(() => setAide(true))}
      data-help={aide ? "Plus ou moins d'icônes" : "Appui : plus ou moins d'icônes · appui long : aide"}
      onClick={() => { if (appui.current.long) return; if (aide) { setAide(false); return; } setOuverte(!ouverte); }}
      aria-label={ouverte ? 'Ranger les icônes' : 'Montrer les icônes'} aria-expanded={ouverte}><ChevronIcon /></button></>}
    </div>
    <div className={`bd-col-icones${ouverte || aide ? ' ouverte' : ''}${neuves ? ' pastilles' : ''}`} inert={!ouverte && !aide}>
    <button aria-label="Appel" data-help="Appeler mes buddies" {...c('#2e9a5b')} onClick={onAppel ?? (() => onToast('Connecte-toi (👤) pour appeler tes buddies'))}>{ic(TEL, '📞')}<span className="mot">Appeler</span></button>
    {/* Avec le joystick, Messages est en bas du joystick : un déplacement, pas une copie. */}
    {!joy && <button aria-label="Messagerie" data-help="Messages" {...c('#3a78c9')} onClick={onMessages ?? (() => onToast('Connecte-toi (👤) pour écrire à tes buddies'))}>{ic(BULLE, '💬')}<span className="mot">Messages</span></button>}
    <button aria-label="Planning" data-help="Planning des sorties" {...c('#d2473f')} onClick={onPlanning ?? (() => onToast('Connecte-toi (👤) pour les plannings de saison'))}>{ic(CALENDRIER, '📅')}<span className="mot">Planning</span></button>
    <button aria-label="Album photo" data-help="Albums des sorties" {...c('#e0892b')} onClick={onAlbum ?? (() => onToast('Connecte-toi (👤) pour les albums'))}>{ic(PHOTO, '📸')}<span className="mot">Album</span></button>
    <button aria-label="Buddy count" data-help="Buddy count : dépenses communes" {...c('#c9862b')} onClick={onExpenses}><BuddyCountIcon /><span className="mot">Dépenses</span></button>
    <button aria-label="Hébergement" data-help="Recherche d'hébergement" {...c('#9b5e34')} onClick={onLodging}><LitMaisonIcon /><span className="mot">Logement</span></button>
    {/* 🚗 : le voyage en voiture (km, coût, péages), venu de la barre de la carte (Seb, 24/11). Garer ma voiture se fait
        maintenant dans Partages, sur la carte (Seb, 5/12, maquette « Photo de ma voiture ») : plus d'appui long ici. */}
    <button aria-label="Voyage en voiture" data-help="Calcul des frais de transport"
      {...c('#c94141')}
      onClick={onTravel}>{neuves ? <VoitureRouteIcon /> : '🛣️'}<span className="mot">Voiture</span></button>
    {/* 👤 Moi, en dernier : venu de la barre de la carte (Seb, 24/11). */}
    <button aria-label="Moi : mon compte" data-help="Mon compte et le support" {...c('#7a5bc4')} onClick={onAccount}>{ic(MOI, '👤')}<span className="mot">Moi</span></button>
    {/* 🔑 Le Super User seul (Seb, 26/11 : « comme je suis modeste, mettons la clé ») : ses demandes de support. */}
    {onSuperUser && superUser() && <button aria-label="Super User" className="bd-col-cle" onClick={onSuperUser}><CleIcon /><span className="mot">Support</span>
      {supportNonLus(e) > 0 && <i className="bd-col-n">{supportNonLus(e)}</i>}</button>}
    {/* ☰ Le bandeau du bas (Sortie, Randos, Forêts…), Super User seul : sous la dernière icône (Seb, 28/11). */}
    {onBandeau && superUser() && <button aria-label="Afficher le bandeau" data-help="Bandeau des outils" onClick={onBandeau}><MenuIcon /><span className="mot">Outils</span></button>}
    </div>
  </div>
  </>;
}

/** ☰ au trait : trois barres. */
function MenuIcon() {
  return <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M4 6h16M4 12h16M4 18h16" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" fill="none" />
  </svg>;
}

/** 🔑 Clé d'or du Super User (Seb, 26/11). */
function CleIcon() {
  return <svg width="34" height="34" viewBox="0 0 48 48" aria-hidden="true">
    <circle cx="15" cy="24" r="9" fill="#f2c230" stroke="#b8860b" strokeWidth="2.2" />
    <circle cx="15" cy="24" r="3.5" fill="#f4f6f8" stroke="#b8860b" strokeWidth="1.6" />
    <path d="M24 24h18M36 24v6M41 24v5" stroke="#b8860b" strokeWidth="4" strokeLinecap="round" />
  </svg>;
}
/** Messages de support pas encore lus (pastille de la clé). */
const supportNonLus = (e: Etat) => { const v = vueSorties(e); return demandesSupport(e).reduce((n, g) => n + nonLus(e, g.id, v.messages), 0)
  + (e.signalements ?? []).filter((x) => !x.suite).length; };

/** Espace du Super User (Seb, 26/11) : onglets Support (demandes, signalements), Utilisateurs (27/11) et Actus (30/11). */
function EspaceSuperUser({ e, onOuvrir, onRetour, onClose, onToast }: { e: Etat; onOuvrir: (id: string) => void; onRetour: () => void; onClose: () => void; onToast: (m: string) => void }) {
  const v = vueSorties(e);
  const l = demandesSupport(e).map((g) => {
    const f = v.messages.filter((m) => m.groupe === g.id && !m.supprime);
    return { g, dernier: f.at(-1), n: nonLus(e, g.id, v.messages) };
  }).sort((a, b) => (b.dernier?.cree_le ?? b.g.modifie_le).localeCompare(a.dernier?.cree_le ?? a.g.modifie_le));
  const moi = e.moi ?? 'moi';
  const [onglet, setOnglet] = useState<'support' | 'utilisateurs' | 'actus' | 'reglages'>('support');
  return <div className="bd-corps">
    <div className="xp-head"><button onClick={onRetour} aria-label="Retour">‹</button><h2>Super User</h2><button onClick={onClose} aria-label="Fermer">✕</button></div>
    {/* Deux onglets (Seb, 27/11) : Support, et Utilisateurs (téléchargements, comptes, usage de chacun). */}
    <div className="su-onglets" role="tablist">
      <button role="tab" aria-selected={onglet === 'support'} className={onglet === 'support' ? 'on' : ''} onClick={() => setOnglet('support')}>Support</button>
      <button role="tab" aria-selected={onglet === 'utilisateurs'} className={onglet === 'utilisateurs' ? 'on' : ''} onClick={() => setOnglet('utilisateurs')}>Utilisateurs</button>
      <button role="tab" aria-selected={onglet === 'actus'} className={onglet === 'actus' ? 'on' : ''} onClick={() => setOnglet('actus')}>Actus</button>
      <button role="tab" aria-selected={onglet === 'reglages'} className={onglet === 'reglages' ? 'on' : ''} data-help="Réglages pour tout le monde : Bud, appels, icônes, test" onClick={() => setOnglet('reglages')}>Réglages</button>
    </div>
    {onglet === 'utilisateurs' ? <Utilisateurs onToast={onToast} /> : onglet === 'actus' ? <SuperActus onToast={onToast} /> : onglet === 'reglages' ? <SuperReglages onToast={onToast} /> : <>
    {/* ✉ Écrire à tout le monde (Seb, 30/11) : dans la discussion « Mountain Buddies » de chacun. */}
    <h3 className="bd-section">Écrire à tout le monde</h3>
    <SuperMessage onToast={onToast} />
    <h3 className="bd-section">Support</h3>
    {l.length ? l.map(({ g, dernier, n }) => {
      const qui = autreDuDuo(g, e);
      return <button key={g.id} className="bd-ligne" onClick={() => onOuvrir(g.id)}>
        <Visage b={qui ?? { id: g.id, nom: '?', photo: null }} />
        {/* Sans autre membre : c'est le Super User qui s'est écrit (essai de « Un souci / Un avis », Seb 3/12). */}
        <span className="bd-texte"><b>{g.fiche ?? qui?.pseudo ?? (g.membres.length <= 1 ? 'Toi (essai)' : '?')}</b>
          <small>{dernier ? `${dernier.par === moi ? 'Toi : ' : ''}${dernier.texte || '📎'}` : relireAppareil(g.nom)}</small></span>
        {n > 0 && <span className="bd-nonlu">{n}</span>}
      </button>;
    }) : <p className="bd-vide">Pas encore de demande</p>}
    <h3 className="bd-section">Signalements</h3>
    <Signalements e={e} />
    </>}
  </div>;
}

/** Icônes au trait de la colonne (règle de Seb : pas d'émojis), même style que Buddy count et le lit dans la maison. */
const TEL = 'M16 9h-5a3 3 0 0 0-3 3c0 15 13 28 28 28a3 3 0 0 0 3-3v-5l-8-3-3 4a20 20 0 0 1-12-12l4-3z';
const BULLE = 'M8 12a4 4 0 0 1 4-4h24a4 4 0 0 1 4 4v16a4 4 0 0 1-4 4H20l-9 7v-7h1a4 4 0 0 1-4-4z';
const CALENDRIER = 'M7 14a4 4 0 0 1 4-4h26a4 4 0 0 1 4 4v22a4 4 0 0 1-4 4H11a4 4 0 0 1-4-4zM7 19h34M16 6v8M32 6v8M15 27h4M22 27h4M29 27h4M15 33h4M22 33h4';
const PHOTO = 'M6 17a3 3 0 0 1 3-3h6l3-5h12l3 5h6a3 3 0 0 1 3 3v18a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3zM24 19a7 7 0 1 0 0 14a7 7 0 1 0 0-14';
/** Moi : une silhouette dans un rond (le rond la distingue du buddy de « Ma position »). */
const MOI = 'M24 5a19 19 0 1 0 0 38a19 19 0 1 0 0-38M24 13a6 6 0 1 0 0 12a6 6 0 1 0 0-12M12 37a13 13 0 0 1 24 0';
/** Un buddy et un + : inviter quelqu'un qui a déjà Mountain Buddies (§7.37). */
const BUDDY_PLUS = 'M20 9a7 7 0 1 0 0 14a7 7 0 1 0 0-14M6 40a14 14 0 0 1 28 0M38 14v12M32 20h12';
const trait = (d: string) => <svg width="28" height="28" viewBox="0 0 48 48" aria-hidden="true" fill="none" stroke="currentColor"
  strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>;

/** Flèche au trait (règle icônes de Seb) ; la colonne la retourne quand les icônes sont sorties. */
function ChevronIcon() {
  return <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M6 9l6 6 6-6" /></svg>;
}

/** Buddy count : B et C entrelacés avec les deux barres du $ (B1), frappés sur une pièce dorée à tranche crénelée,
 * avec un reflet et une petite ombre, partout où il apparaît (Seb, 26/11 : pièce A). */
const CRANS = Array.from({ length: 60 }, (_, i) => {
  const a = (i / 60) * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a);
  return `M${(24 + 18.6 * c).toFixed(2)} ${(24 + 18.6 * s).toFixed(2)}L${(24 + 21 * c).toFixed(2)} ${(24 + 21 * s).toFixed(2)}`;
}).join('');
export function BuddyCountIcon({ taille = 38 }: { taille?: number }) {
  const id = useId().replace(/:/g, '');
  const t = { fontFamily: 'Inter, Roboto, Arial, sans-serif', fontWeight: 800, fontSize: 28, textAnchor: 'middle' as const, fill: '#6b4700', stroke: 'none' };
  return <svg width={taille} height={taille} viewBox="0 0 48 48" aria-hidden="true">
    <defs>
      <radialGradient id={`or${id}`} cx="35%" cy="30%" r="75%"><stop offset="0" stopColor="#fff3b0" /><stop offset=".45" stopColor="#f2c230" /><stop offset="1" stopColor="#b8860b" /></radialGradient>
      <filter id={`om${id}`}><feDropShadow dx="0" dy="1.2" stdDeviation="1" floodOpacity=".35" /></filter>
    </defs>
    <g filter={`url(#om${id})`}>
      <circle cx="24" cy="24" r="21" fill="#b8860b" />
      <path d={CRANS} stroke="#7a5200" strokeWidth="1.1" />
      <circle cx="24" cy="24" r="18.2" fill={`url(#or${id})`} stroke="#9a6e00" strokeWidth="1.2" />
      <circle cx="24" cy="24" r="15" fill="none" stroke="#fff6c8" strokeWidth="1" opacity=".8" />
      <circle cx="24" cy="24" r="14.3" fill="none" stroke="#a87a00" strokeWidth="1" />
    </g>
    <g transform="translate(24 24) scale(.62) translate(-24 -24)" fill="none" stroke="#6b4700" strokeWidth="2.6" strokeLinecap="round">
      <text x="17" y="34" {...t}>B</text><text x="31" y="34" {...t}>C</text>
      <path d="M21 4v8M27 4v8M21 34v9M27 34v9" />
    </g>
  </svg>;
}

/** Hébergement : une maison en couleur, toit rouge, sol, et un lit à couverture bleue (Seb, 26/11, maison 2). */
function LitMaisonIcon() {
  return <svg width="34" height="34" viewBox="0 0 48 48" aria-hidden="true">
    <path d="M10 20h28v22H10z" fill="#f5e6c8" stroke="#8a5a2b" strokeWidth="2" />
    <path d="M4 23L24 6l20 17" fill="none" stroke="#c94141" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M8 42h32" stroke="#8a5a2b" strokeWidth="2.6" strokeLinecap="round" />
    <rect x="14" y="30" width="20" height="7" rx="2" fill="#3a78c9" />
    <rect x="14" y="28" width="6" height="4" rx="1.5" fill="#fff" stroke="#8a5a2b" strokeWidth="1" />
    <path d="M14 27v12M34 33v6" stroke="#5a3a1a" strokeWidth="2.2" strokeLinecap="round" />
  </svg>;
}

function Qr({ texte }: { texte: string }) {
  const q = qrcode(0, 'M'); q.addData(texte); q.make();
  const n = q.getModuleCount();
  let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c + 2},${r + 2}h1v1h-1z`;
  return <svg className="bd-qr" viewBox={`0 0 ${n + 4} ${n + 4}`} shapeRendering="crispEdges"><rect width="100%" height="100%" fill="#fff" /><path d={d} fill="#000" /></svg>;
}

// ------------------------------------------------------------------ inviter

type Formulaire = { canal: 'mail' | 'sms'; nom: string; contact: string };

/**
 * Les quatre façons d'inviter (écran 20) : Contacts, Partager, Téléphone, QR code. On n'invite que des gens qu'on
 * connaît, jamais par recherche (spec §3.5). Le message part tout de suite, même sans réseau ; l'invitation
 * est enregistrée par `onInvite` (et envoyée au serveur au retour du réseau).
 */
function Inviter({ nomGroupe, liens, onInvite, onToast, sortie = false, membres = [] }: {
  nomGroupe: string; onInvite: (i: NouvelleInvitation) => void; onToast: (m: string) => void;
  /** Les invitations déjà faites (on y prend les liens du groupe, canal « qr », et les buddies déjà invités). */
  liens: { canal: Canal; code: string; approbation?: boolean; buddy?: string }[];
  /** Les identifiants de ceux déjà dans le groupe (pas à reproposer). */
  membres?: string[];
  /** Invitation à une sortie (une sortie de Me Time) plutôt qu'à un groupe. */
  sortie?: boolean;
}) {
  const [form, setForm] = useState<Formulaire | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [unBuddy, setUnBuddy] = useState(false);
  // Les deux liens du groupe (Seb, 27/11, §7.29) : « entrée directe » (30 jours) ou « un admin accepte » (sans fin).
  const [approbation, setApprobation] = useState(false);
  const [crees, setCrees] = useState<{ code: string; approbation: boolean }[]>([]);
  const texte = (code: string) => `${nomAffiche()} t'invite ${sortie ? 'à' : 'dans'} « ${nomGroupe} » sur Mountain Buddies, pour nos sorties montagne : ${lien(code)}`;
  const pret = () => { if (!nomGroupe.trim()) { onToast(`Donne d’abord un nom ${sortie ? 'à la sortie' : 'au groupe'}`); return false; } return true; };

  const envoyer = async (canal: Canal, nom: string, contact: string) => {
    const code = nouveauCode();
    // L'invitation part au serveur avant le SMS : le copain peut ouvrir le lien tout de suite.
    // Par mail, c'est le serveur qui envoie le mail (Brevo), au retour du réseau si besoin.
    onInvite({ canal, nom: nom.trim() || contact, contact, code });
    setForm(null);
    if (canal === 'mail') return;
    try {
      if (Capacitor.isNativePlatform()) await Natif.sms({ numero: contact, texte: texte(code) });
      else window.location.href = `sms:${encodeURIComponent(contact)}?body=${encodeURIComponent(texte(code))}`;
    } catch (err) { onToast(String((err as Error).message)); }
  };
  const contacts = async () => {
    if (!pret()) return;
    if (!Capacitor.isNativePlatform()) { setForm({ canal: 'sms', nom: '', contact: '' }); return; }
    try {
      const c = await Natif.pickContact();
      await envoyer('contacts', c.nom, c.telephone);
    } catch { /* choix annulé */ }
  };
  const lienDuType = (avecAccord: boolean) => {
    const deja = [...liens.filter((i) => i.canal === 'qr'), ...crees].find((i) => !!i.approbation === avecAccord)?.code;
    if (deja) return deja;
    const code = nouveauCode();
    onInvite({ canal: 'qr', nom: '', contact: '', code, approbation: avecAccord });
    setCrees((l) => [...l, { code, approbation: avecAccord }]);
    return code;
  };
  const montrerQr = () => {
    if (!pret()) return;
    setApprobation(false);
    setQr(lienDuType(false));
  };
  const choisirType = (avecAccord: boolean) => { setApprobation(avecAccord); setQr(lienDuType(avecAccord)); };
  // Le lien part dans WhatsApp (un groupe WhatsApp entier, Seb 27/11) ou ailleurs, une fois connu du serveur.
  const texteLien = (code: string) => sortie ? texte(code)
    : `Salut ! Je vous invite dans mon groupe Mountain Buddies « ${nomGroupe} » : sorties, traces, photos et dépenses au même endroit. ${lien(code)}`;
  const partagerLien = async (code: string, whatsapp: boolean) => {
    await Promise.race([envoyerAttente(), new Promise((r) => setTimeout(r, 4000))]);
    const t = texteLien(code);
    try {
      if (whatsapp) window.open(`https://wa.me/?text=${encodeURIComponent(t)}`, '_system');
      else if (Capacitor.isNativePlatform()) await Natif.partager({ titre: nomGroupe, texte: t });
      else if (navigator.share) await navigator.share({ title: nomGroupe, text: t });
      else { await navigator.clipboard.writeText(t); onToast('Copié : colle-le dans un message'); }
    } catch { /* annulé */ }
  };

  return <>
    <div className="bd-inviter">
      {/* Quelqu'un qui a déjà Mountain Buddies (Seb, 2/12, §7.37) : invité dans l'appli, sans lien. */}
      {!sortie && <button data-help="Inviter quelqu'un qui a déjà Mountain Buddies : un buddy de tes autres groupes, ou par son pseudo. Il reçoit l'invitation dans l'appli."
        onClick={() => { if (pret()) setUnBuddy(true); }}><span>{trait(BUDDY_PLUS)}</span>Buddy</button>}
      <button onClick={() => void contacts()}><span>📇</span>Contacts</button>
      <button onClick={() => { if (pret()) setForm({ canal: 'mail', nom: '', contact: '' }); }}><span>✉️</span>Mail</button>
      <button onClick={() => { if (pret()) setForm({ canal: 'sms', nom: '', contact: '' }); }}><span>📱</span>Téléphone</button>
      <button onClick={montrerQr}><span>🔳</span>Lien, QR</button>
    </div>
    {unBuddy && <InviterUnBuddy deja={new Set([...membres, ...liens.map((i) => i.buddy).filter((x): x is string => !!x)])}
      onFermer={() => setUnBuddy(false)} onChoisi={(b) => {
        onInvite({ canal: 'buddy', nom: b.pseudo, contact: '', code: nouveauCode(), buddy: b.id });
        setUnBuddy(false); onToast(`${b.pseudo} reçoit l’invitation dans l’appli`);
      }} />}
    {form && <div className="bd-voile" onClick={() => setForm(null)}><div className="bd-feuille" onClick={(ev) => ev.stopPropagation()}>
      <h3>{form.canal === 'mail' ? 'Inviter par mail' : 'Inviter par SMS'}</h3>
      <label className="field">Son prénom<input value={form.nom} onChange={(ev) => setForm({ ...form, nom: ev.target.value })} placeholder="Julie" /></label>
      <label className="field">{form.canal === 'mail' ? 'Son adresse e-mail' : 'Son numéro de téléphone'}
        <input type={form.canal === 'mail' ? 'email' : 'tel'} inputMode={form.canal === 'mail' ? 'email' : 'tel'} value={form.contact}
          onChange={(ev) => setForm({ ...form, contact: ev.target.value })} placeholder={form.canal === 'mail' ? 'julie@exemple.fr' : '06 12 34 56 78'} /></label>
      {form.canal === 'mail' && <p className="hint">Mountain Buddies lui envoie le mail, avec le lien pour rejoindre {sortie ? 'la sortie' : 'le groupe'}. Sans réseau, il part au retour du réseau.</p>}
      <button className="primary" disabled={!form.contact.trim()} onClick={() => void envoyer(form.canal, form.nom, form.contact.trim())}>
        {form.canal === 'mail' ? 'Envoyer l’invitation' : 'Écrire le SMS'}</button>
      <CroixFermer onClick={() => setForm(null)} />
    </div></div>}
    {qr && <div className="bd-voile" onClick={() => setQr(null)}><div className="bd-feuille bd-centre" onClick={(ev) => ev.stopPropagation()}>
      <h3>{nomGroupe}</h3>
      {!sortie && <div className="bd-types-lien">
        <button className={approbation ? '' : 'choisi'} onClick={() => choisirType(false)}><b>Entrée directe</b><small>valable 30 jours</small></button>
        <button className={approbation ? 'choisi' : ''} onClick={() => choisirType(true)}><b>Un admin accepte</b><small>le lien ne périme pas</small></button>
      </div>}
      <Qr texte={lien(qr)} />
      {/* Le lien en clair, avec « Copier » (Seb, 27/11). */}
      <div className="bd-lien-copier">
        <span>{lien(qr)}</span>
        <button onClick={() => { void navigator.clipboard?.writeText(lien(qr)).then(() => onToast('Lien copié')).catch(() => onToast(lien(qr))); void envoyerAttente(); }}>Copier</button>
      </div>
      <p className="hint">Un seul lien pour tous tes copains, même dans un groupe WhatsApp. Il ouvre la page de Mountain Buddies, puis les fait entrer {sortie ? 'dans la sortie' : approbation ? 'quand un admin accepte leur demande' : 'dans le groupe'}. Ils peuvent aussi viser ce code avec l'appareil photo.</p>
      <button className="primary" onClick={() => void partagerLien(qr, true)}>Envoyer dans WhatsApp</button>
      <button onClick={() => void partagerLien(qr, false)}>Partager ailleurs</button>
      <button onClick={() => setQr(null)}>Fermer</button>
    </div></div>}
  </>;
}

// ------------------------------------------------------------------ Sorties

const MOIS = ['JANV', 'FÉVR', 'MARS', 'AVR', 'MAI', 'JUIN', 'JUIL', 'AOÛT', 'SEPT', 'OCT', 'NOV', 'DÉC'];
const jourMois = (d: string) => ({ j: String(+d.slice(8, 10)), m: MOIS[+d.slice(5, 7) - 1] ?? '' });
/** Les dates d'une sortie, courtes et toujours pareilles (Seb, 3/12) : 11/01/2026, 11-13/01/2026, 30/01-02/02/2026,
 * 30/12/2026-02/01/2027. */
export function dates(x: { debut: string; fin: string }) {
  const [a, m, j] = x.debut.split('-'), [a2, m2, j2] = (x.fin || x.debut).split('-');
  if (x.fin <= x.debut) return `${j}/${m}/${a}`;
  if (a !== a2) return `${j}/${m}/${a}-${j2}/${m2}/${a2}`;
  if (m !== m2) return `${j}/${m}-${j2}/${m2}/${a}`;
  return `${j}-${j2}/${m}/${a}`;
}
export function quandSortie(x: Sortie) {
  const n = joursAvant(x);
  if (x.fin < aujourdhui()) return 'Sortie passée';
  if (n <= 0) return 'En cours';
  return n === 1 ? 'Demain' : `Dans ${n} jours`;
}

/** Photo carrée datée (même code dans la liste, le groupe et le panneau de partage). */
export function Carre({ x, taille = 56 }: { x: Sortie; taille?: number }) {
  const { j, m } = jourMois(x.debut);
  return <span className="bd-carre" style={{ width: taille, height: taille, background: x.photo ? `center/cover url("${x.photo}")` : couleur(x.id) }}>
    <span className="bd-date"><small>{m}</small><b>{j}</b></span></span>;
}

/** Grande image d'une sortie (le prochain en haut de la liste, les cartes d'un groupe). */
/** « 1 buddy · 1 invité » sous le nom du groupe (Seb, 26/11 : « Groupe » en trop ; les invitations à part). */
function nbBuddies(g: Groupe) {
  const n = g.membres.length, i = g.invitations.filter((x) => x.canal !== 'qr').length;
  return `${n} ${n > 1 ? 'buddies' : 'buddy'}${i ? ` · ${i} invité${i > 1 ? 's' : ''}` : ''}`;
}

/** Les initiales des partants, petites et empilées : 3 au plus, puis « +2 » (Seb, 26/11, version B). */
function Partants({ x }: { x: Sortie }) {
  const n = x.participants.length;
  if (!n) return null;
  return <span className="bd-partants">{x.participants.slice(0, 3).map((b) => <Visage key={b.id} b={b} taille={22} />)}
    {n > 3 && <i>+{n - 3}</i>}</span>;
}

export function LigneSortie({ x, onClick }: { x: Sortie; onClick: () => void }) {
  return <button className="bd-sortie-ligne" onClick={onClick}>
    <span className="bd-bande" style={{ background: couleur(x.id) }} />
    <span className="bd-texte"><b>{x.nom}</b>
      <small><b className="bd-periode">{dates(x)}</b>{x.attente ? ' · 🕓' : ''}<Partants x={x} /></small></span>
  </button>;
}

/** Photo de l'affiche : celle choisie à la création, sinon la couverture du carnet, la première photo de l'album
 * qui n'est pas un film (Seb, 3/12 : « si la première est une vidéo, il faut prendre la seconde »). */
function useCouverture(x: Sortie): string | null {
  const e = useBuddies();
  const p = useMemo(() => {
    if (x.photo) return null;
    const l = choixPhotos(vueSorties(e).photos.filter((y) => y.sortie === x.id)).photos;
    return l.find((y) => !y.video) ?? l[0] ?? null;
  }, [e, x.id, x.photo]);
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    if (!p) { setSrc(null); return; }
    let vivant = true;
    void adresseAlbum(p.id, 'grande', p.envoyee).then((u) => { if (vivant) setSrc(u); });
    return () => { vivant = false; };
  }, [p?.id, p?.envoyee]); // eslint-disable-line react-hooks/exhaustive-deps
  return x.photo ?? src;
}

function Affiche({ x, petite = false, onClick }: { x: Sortie; petite?: boolean; onClick: () => void }) {
  const photo = useCouverture(x);
  // Sortie passée sans photo : une ligne compacte, couleur en bande à gauche, partants sous le titre (Seb, 26/11).
  if (petite && !photo) return <LigneSortie x={x} onClick={onClick} />;
  return <button className={`bd-affiche${petite ? ' petite' : ''}`} onClick={onClick}
    style={{ background: photo ? `linear-gradient(#0000 40%, #000a), center/cover url("${photo}")` : `linear-gradient(#0000 30%, #0008), ${couleur(x.id)}` }}>
    {!petite && <span className="bd-pastille">{quandSortie(x)}</span>}
    <b>{x.nom}</b>
    <small>{petite ? dates(x) : `${dates(x)} · ${x.participants.length} partant${x.participants.length > 1 ? 's' : ''}`}{x.attente ? ' · 🕓' : ''}{petite && <Partants x={x} />}</small>
  </button>;
}

/** Celui qui a créé la sortie (ou pas encore synchronisé : c'est moi) ou un admin de son groupe peut le supprimer. */
export const peutSupprimer = (x: Sortie, e: Etat) => !x.par || x.par === e.moi || appliquer(e).some((g) => g.id === x.groupe && estAdmin(g, e));

/** Poubelle (Seb, 25 novembre) : supprimé tout de suite, « Annuler » 10 secondes ; le serveur garde tout. */
function useSuppression() {
  const [copie, setCopie] = useState<Sortie | null>(null);
  const minuteur = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (minuteur.current) clearTimeout(minuteur.current); }, []);
  const supprimer = (x: Sortie) => {
    if (minuteur.current) clearTimeout(minuteur.current);
    supprimerSortie(x.id);
    setCopie(x);
    minuteur.current = setTimeout(() => setCopie(null), 10000);
  };
  const annuler = () => { if (minuteur.current) clearTimeout(minuteur.current); if (copie) remettreSortie(copie); setCopie(null); };
  const bandeau = copie && <div className="bd-bandeau bd-bandeau-bas">« {copie.nom} » supprimé<button className="bd-lien" onClick={annuler}>Annuler</button></div>;
  return { supprimer, bandeau };
}

/** Feuille « Nom du … » : changer le nom d'une sortie, d'un groupe ou du Me Time. */
export function FeuilleNom({ titre, nom, onEnregistrer, onFermer, onToast, children }: {
  titre: string; nom: string; onEnregistrer: (nom: string) => void; onFermer: () => void; onToast: (m: string) => void; children?: React.ReactNode;
}) {
  const [texte, setTexte] = useState(nom);
  const valider = () => {
    try { if (texte.trim() !== nom) onEnregistrer(texte); onFermer(); } catch (err) { onToast((err as Error).message); }
  };
  return <div className="bd-voile" onClick={onFermer}><div className="bd-feuille" onClick={(ev) => ev.stopPropagation()}>
    <h3>{titre}</h3>
    <input className="bd-titre-champ" value={texte} maxLength={80} autoFocus aria-label={titre}
      onChange={(ev) => setTexte(ev.target.value)} onKeyDown={(ev) => { if (ev.key === 'Enter') valider(); }} />
    {children}
    <button className="primary" onClick={valider}>Enregistrer</button>
    <CroixFermer onClick={onFermer} />
  </div></div>;
}

/** Le lien d'invitation réutilisable (comme le QR code) d'un groupe ou d'une sortie ; créé la première fois. */
export function lienReutilisable(c: { groupe: Groupe } | { sortie: Sortie }): string {
  const l = 'groupe' in c ? c.groupe.invitations : c.sortie.invitations;
  const deja = l.find((i) => i.canal === 'qr')?.code;
  if (deja) return lien(deja);
  const code = nouveauCode();
  const i = { canal: 'qr' as Canal, nom: '', contact: '', code };
  if ('groupe' in c) inviter(c.groupe.id, i); else inviterSortie(c.sortie.id, i);
  return lien(code);
}

/** « Partager » de la barre d'appui long (Seb, 26/11) : une sortie, son résumé et un lien pour la rejoindre ; un groupe,
 * son lien d'invitation. Par la feuille de partage du téléphone (WhatsApp, SMS, mail…), sinon copié. */
export function texteChoix(c: { groupe: Groupe } | { sortie: Sortie }, nomGroupe: string) {
  let titre: string, texte: string;
  if ('groupe' in c) {
    titre = c.groupe.nom;
    texte = `${nomAffiche()} t'invite dans « ${c.groupe.nom} » sur Mountain Buddies, pour nos sorties montagne : ${lienReutilisable(c)}`;
  } else {
    const x = c.sortie;
    titre = x.nom;
    texte = [x.nom, [dates(x), x.lieu, nomGroupe].filter(Boolean).join(' · '),
      x.participants.length > 1 ? `${x.participants.length} partants` : '',
      `Rejoins la sortie sur Mountain Buddies : ${lienReutilisable(c)}`].filter(Boolean).join('\n');
  }
  return { titre, texte };
}
async function partagerChoix(c: { groupe: Groupe } | { sortie: Sortie }, nomGroupe: string, onToast: (m: string) => void) {
  const { titre, texte } = texteChoix(c, nomGroupe);
  // Le lien doit être connu du serveur avant de partir (4 s au plus) : un mot s'affiche si ça traîne (Seb, 3/12 : « très lent »).
  const lent = setTimeout(() => onToast('Partage en préparation…'), 400);
  await Promise.race([envoyerAttente(), new Promise((r) => setTimeout(r, 4000))]);
  clearTimeout(lent);
  try {
    if (Capacitor.isNativePlatform()) await Natif.partager({ titre, texte });
    else if (navigator.share) await navigator.share({ title: titre, text: texte });
    else { await navigator.clipboard.writeText(texte); onToast('Copié : colle-le dans un message'); }
  } catch { /* annulé */ }
}

/** Icône Partager au trait (trois points reliés). */
export function PartagerIcon() {
  return <svg width="24" height="24" viewBox="0 0 48 48" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="36" cy="10" r="5" /><circle cx="12" cy="24" r="5" /><circle cx="36" cy="38" r="5" /><path d="M16.5 21.5l15-8.5M16.5 26.5l15 8.5" /></svg>;
}

/**
 * Appui long sur un groupe ou une sortie, comme WhatsApp (Seb, 26/11) : la ligne est choisie et une barre ardoise
 * prend le haut : ✕, Modifier (le nom), Partager, Supprimer (une sortie : son créateur ou un admin, avec « Annuler »).
 * Un appui normal ouvre toujours.
 */
type Choix = { groupe: Groupe } | { sortie: Sortie };
function useChoix(e: Etat, groupes: Groupe[], onToast: (m: string) => void, supprimer: (x: Sortie) => void, albums = false) {
  const [choix, setChoix] = useState<Choix | null>(null);
  const [nommer, setNommer] = useState(false);
  const [confirmer, setConfirmer] = useState<Groupe | null>(null);
  // 🔗 Partager : la sortie elle-même dans les listes de sorties ; son album dans la liste des albums (Seb, 3/12, §7.38).
  const [album, setAlbum] = useState<{ x: Sortie; nomGroupe: string } | null>(null);
  // La sortie elle-même : la même feuille, dans Mountain Buddies (groupe, buddy) ou un lien ailleurs (Seb, 3/12).
  const [sortieP, setSortieP] = useState<{ x: Sortie; nomGroupe: string } | null>(null);
  const t = useRef<number | undefined>(undefined);
  const long = useRef(false);
  const arreter = () => clearTimeout(t.current);
  const appui = (c: Choix) => ({
    onPointerDown: () => { long.current = false; arreter(); t.current = window.setTimeout(() => { long.current = true; setChoix(c); navigator.vibrate?.(20); }, 550); },
    onPointerUp: arreter, onPointerLeave: arreter, onPointerCancel: arreter,
    onContextMenu: (ev: React.MouseEvent) => ev.preventDefault(),
    // Le toucher qui suit un appui long ne rouvre pas la ligne.
    onClickCapture: (ev: React.MouseEvent) => { if (long.current) { ev.stopPropagation(); ev.preventDefault(); long.current = false; } },
  });
  const choisi = (c: Choix) => !!choix && ('groupe' in c ? 'groupe' in choix && choix.groupe.id === c.groupe.id : 'sortie' in choix && choix.sortie.id === c.sortie.id);
  const nom = choix ? ('groupe' in choix ? choix.groupe.nom : choix.sortie.nom) : '';
  const nomGroupe = choix && 'sortie' in choix ? groupes.find((g) => g.id === choix.sortie.groupe)?.nom ?? '' : '';
  const barre = choix && <div className="bd-barre-choix">
    <button onClick={() => setChoix(null)} aria-label="Annuler le choix">✕</button>
    <b>{nom}</b><span style={{ flex: 1 }} />
    <button onClick={() => setNommer(true)} aria-label={`Changer le nom de ${nom}`}><PencilIcon size={22} /></button>
    <button onClick={() => { if ('sortie' in choix) (albums ? setAlbum : setSortieP)({ x: choix.sortie, nomGroupe }); else void partagerChoix(choix, nomGroupe, onToast); setChoix(null); }} aria-label={`Partager ${nom}`}><PartagerIcon /></button>
    {'sortie' in choix && peutSupprimer(choix.sortie, e) && <button onClick={() => { supprimer(choix.sortie); setChoix(null); }} aria-label={`Supprimer ${nom}`}><TrashIcon size={22} /></button>}
    {'groupe' in choix && estAdmin(choix.groupe, e) && <button onClick={() => { setConfirmer(choix.groupe); setChoix(null); }} aria-label={`Supprimer ${nom}`}><TrashIcon size={22} /></button>}
    {nommer && <FeuilleNom titre={'groupe' in choix ? 'Nom du groupe' : 'Nom de la sortie'} nom={nom} onToast={onToast}
      onEnregistrer={(n) => ('groupe' in choix ? renommerGroupe(choix.groupe.id, n) : renommerSortie(choix.sortie.id, n))}
      onFermer={() => { setNommer(false); setChoix(null); }}>
      {'sortie' in choix && <ActiviteChoix x={choix.sortie} />}</FeuilleNom>}
  </div>;
  // Un groupe emporte ses sorties : on demande d'abord (Seb, 26/11).
  const confirmation = confirmer && <div className="bd-voile" onClick={() => setConfirmer(null)}>
    <div className="bd-feuille" onClick={(ev) => ev.stopPropagation()}>
      <h3>Supprimer « {confirmer.nom} » ?</h3>
      <p>Le groupe et ses sorties disparaissent pour tous ses buddies.</p>
      <button className="stop" onClick={() => { supprimerGroupe(confirmer.id); onToast(`« ${confirmer.nom} » supprimé`); setConfirmer(null); }}>Supprimer le groupe</button>
      <CroixFermer onClick={() => setConfirmer(null)} />
    </div></div>;
  const partage = album && <PartageAlbum x={album.x} nPhotos={(e.photos ?? []).filter((p) => p.sortie === album.x.id && !p.video).length} onToast={onToast}
    onFermer={() => setAlbum(null)} onInviter={() => { void partagerChoix({ sortie: album.x }, album.nomGroupe, onToast); setAlbum(null); }} />;
  const partageSortie = sortieP && <PartageAlbum x={sortieP.x} nPhotos={0} onToast={onToast} onFermer={() => setSortieP(null)}
    sortie={{ lien: () => lienReutilisable({ sortie: sortieP.x }), ailleurs: () => partagerChoix({ sortie: sortieP.x }, sortieP.nomGroupe, onToast) }} />;
  return { appui, choisi, barre: <>{barre}{confirmation}{partage}{partageSortie}</> };
}

/** La liste des albums, avec l'appui long des sorties (Partager l'album, Modifier, Supprimer). */
function AlbumsChoix(p: Omit<Parameters<typeof Albums>[0], 'appui' | 'choisi' | 'barre'> & { onToast: (m: string) => void }) {
  const e = useBuddies();
  const suppression = useSuppression();
  const ch = useChoix(e, appliquer(e), p.onToast, suppression.supprimer, true);
  return <>{suppression.bandeau}<Albums {...p} appui={(x) => ch.appui({ sortie: x })} choisi={(x) => ch.choisi({ sortie: x })} barre={ch.barre} /></>;
}

type Vue = { ecran: 'liste' } | { ecran: 'groupe'; id: string } | { ecran: 'nouveau' } | { ecran: 'sortie'; groupe: string }
  | { ecran: 'plannings'; groupe?: string } | { ecran: 'planning'; id: string; groupe?: string; conv?: string } | { ecran: 'dispos'; id: string; groupe?: string; conv?: string }
  | { ecran: 'nvPlanning'; groupe?: string; poster?: { groupe?: string; sortie?: string } } | { ecran: 'albums'; groupe?: string } | { ecran: 'album'; id: string; groupe?: string; carnet?: boolean }
  | { ecran: 'carnet'; id: string; groupe?: string } | { ecran: 'ecrire'; id: string; groupe?: string }
  | { ecran: 'comptes'; groupe?: string } | { ecran: 'count'; id: string; groupe?: string } | { ecran: 'depense'; id: string; depense?: string; groupe?: string }
  | { ecran: 'dodo'; id: string; groupe?: string } | { ecran: 'messages'; groupe?: string } | { ecran: 'conv'; id: string; retour?: 'superUser'; joint?: File[] } | { ecran: 'nouvelleConv' } | { ecran: 'superUser' } | { ecran: 'bud' }
  | { ecran: 'nvCount'; groupe: string } | { ecran: 'nvCountSortie'; groupe: string };
/** Ouvrir Buddies ailleurs que sur la liste : un groupe (‹ depuis la carte), l'album ou le carnet d'une sortie. */
export type DepartBuddies = string | { ecran: 'album' | 'carnet' | 'count' | 'dodo'; sortie: string; groupe: string } | { ecran: 'conv'; id: string; joint?: File[] }
  /** 📅 Un planning du fil d'une sortie, ou d'un lien reçu ; un nouveau planning à poster dans le fil d'une sortie (§7.28). */
  | { ecran: 'planning' | 'dispos'; id: string; groupe?: string } | { ecran: 'nvPlanning'; groupe: string; poster: { sortie: string } };

/** Ce qu'on montre sur la carte : une sortie (sa conversation ouverte si `parler`), des traces, un point d'un message,
 * ou les buddies visibles (📍 de la colonne) centrés sur l'un d'eux (`positions` = son identifiant). */
export type CarteBuddies = { sortie?: Sortie; traces: TraceBuddy[]; parler?: boolean; point?: PointCarte; positions?: string;
  /** Messagerie descendue sur la carte (Seb, 27/11) : elle reste ouverte et cache ces pixels du bas ; on montre au-dessus. */
  cache?: number };

export function Buddies({ onClose, onToast, onAccount, onExpenses, onLodging, onTravel, onCarte, onBandeau, depart }: {
  onBandeau?: () => void; onClose: () => void; onToast: (m: string, ms?: number) => void; onAccount: () => void; onExpenses: () => void; onLodging: () => void; onTravel: () => void;
  /** Ouvrir une sortie sur la carte (écran 4), ou une trace partagée dans un groupe. */
  onCarte: (x: CarteBuddies) => void;
  depart?: DepartBuddies;
}) {
  const e = useBuddies();
  const compte = useCompte();
  // La messagerie coulisse sur la carte (Seb, 27/11).
  const cl = useCoulisse();
  // « Appeler qui ? » : tout le monde (true), ou le groupe / la sortie ouverts quand on appelle par le téléphone.
  const [appelerQui, setAppelerQui] = useState<boolean | { cle: string; ids: string[] }>(false);
  // La fiche d'un buddy, en touchant sa pastille ou son nom dans la messagerie (Seb, 2/12).
  const [fiche, setFiche] = useState<Buddy | null>(null);
  // 🗺 Carte montrée ou suivie en s'écrivant : la conversation descend pour laisser voir la carte.
  const ap = useAppel();
  const carteMuette = ap?.muette && (ap.jeMontre || ap.suit) ? ap.carte : null;
  useEffect(() => { if (carteMuette) cl.descendre(); }, [carteMuette]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => siCarteAbsente(() => onToast('Sa carte n’est plus montrée')), [onToast]);
  const [vue, setVue] = useState<Vue>(typeof depart === 'string' ? { ecran: 'groupe', id: depart }
    : depart && 'sortie' in depart ? { ecran: depart.ecran, id: depart.sortie, groupe: depart.groupe } : depart ?? { ecran: 'liste' });
  // Plus de ‹ à l'écran (Seb, 26/11) : le retour du téléphone, comme ✕, revient à l'écran d'avant.
  const fermer = useRef(onClose);
  fermer.current = onClose;
  useEffect(() => {
    let sub: { remove: () => Promise<void> } | null = null, vivant = true;
    void CapApp.addListener('backButton', () => retourOuFermer(fermer.current)).then((h) => { if (vivant) sub = h; else void h.remove(); }).catch(() => { /* web */ });
    return () => { vivant = false; void sub?.remove(); };
  }, []);
  // Derniers ouverts (proposés en premier pour associer une trace) : le groupe, la sortie de l'album, du carnet…
  useEffect(() => {
    if (vue.ecran === 'groupe') noterOuvert('groupes', vue.id);
    else if ('id' in vue && ['album', 'carnet', 'ecrire', 'count', 'depense', 'dodo'].includes(vue.ecran)) noterOuvert('sorties', vue.id);
    if ('groupe' in vue && vue.groupe) noterOuvert('groupes', vue.groupe);
  }, [vue]);
  // Ouvert : on regarde les nouveautés toutes les minutes ; fermé, la pastille de 👥 repart de maintenant.
  useEffect(() => {
    const sync = () => { void synchroniser().then((r) => r.forEach(onToast)).catch(() => undefined); };
    sync();
    const t = setInterval(sync, 60_000);
    return () => { clearInterval(t); marquerVu(); };
  }, [onToast]);

  // Descendue, la messagerie reste ouverte quand on montre un point ou une trace : la carte est au-dessus.
  const cache = () => (cl.bas ? document.querySelector<HTMLElement>('.buddies')?.offsetHeight : undefined);
  // Rouverte en bas de l'écran, la conversation montre ses derniers messages.
  const convOuverte = vue.ecran === 'conv' || vue.ecran === 'groupe' ? vue.id : '';
  useEffect(() => {
    if (!cl.bas || !convOuverte) return;
    const t = setTimeout(() => enBas(document.querySelector<HTMLElement>('.buddies')), 300);
    return () => clearTimeout(t);
  }, [vue.ecran, convOuverte, cl.bas]);

  if (!connecte(compte)) {
    const colonne = <Colonne onClose={onClose} onToast={onToast} onExpenses={onExpenses} onLodging={onLodging} onTravel={onTravel} onAccount={onAccount} />;
    return <div className="buddies">{colonne}<div className="bd-corps">
      <p className="bd-vide">Connecte-toi pour retrouver tes copains, créer tes groupes et partager vos sorties.</p>
      <button className="primary bd-grand" onClick={onAccount}>👤 Me connecter</button>
      {rejointsEnAttente(e).length > 0 && <p className="hint">🕓 Une invitation t'attend : elle s'ouvrira une fois connecté.</p>}
    </div></div>;
  }

  const groupes = appliquer(e);
  // Discussion à deux avec un buddy (toujours la même) : elle s'ouvre, créée au besoin.
  const parlerA = (b: Buddy) => void ouvrirDuo(b).then((id) => setVue({ ecran: 'conv', id })).catch((err: Error) => onToast(err.message));
  const { sorties, traces, plannings, photos, depenses, hebergements } = vueSorties(e);
  const ouvrir = (x: Sortie, parler = false) => onCarte({ sortie: x, traces: traces.filter((t) => t.sortie === x.id), parler });
  // Une sortie terminé s'ouvre sur son carnet (spec §5.4) ; la carte reste à un toucher.
  const voir = (x: Sortie) => (x.fin < aujourdhui() ? setVue({ ecran: 'carnet', id: x.id, groupe: vue.ecran === 'groupe' ? vue.id : undefined }) : ouvrir(x));
  const trouve = vue.ecran === 'groupe' ? groupes.find((x) => x.id === vue.id) : undefined;
  // Une discussion à deux (duo, support) n'a pas d'écran de groupe : son nom est technique (infos du support).
  // On y arrivait en revenant d'un écran ouvert depuis la conversation (Seb, 26/11) : on montre la conversation.
  const g = trouve && !aDeux(trouve) ? trouve : undefined;
  const enConv = vue.ecran === 'conv' || (!!trouve && aDeux(trouve));
  // Groupe perso, sans nom (« Seul », Seb 26 novembre) : il naît à la première sortie seul.
  const meTime = groupes.find((x) => x.nature === 'me_time');
  // 📅 : les plannings du groupe ouvert, sinon de toutes mes bandes (spec §5.5).
  const ici = 'groupe' in vue ? vue.groupe : vue.ecran === 'groupe' || vue.ecran === 'conv' ? vue.id : undefined;
  // 💶 : le Buddy count de la sortie ouverte, sinon tous ceux du groupe ouvert (ou de tous).
  const sortieIci = 'id' in vue && ['carnet', 'ecrire', 'album', 'count', 'depense', 'dodo'].includes(vue.ecran) && sorties.some((x) => x.id === vue.id) ? vue.id : undefined;
  // Buddy counts (Seb, 26/11, §7.20) : celui de groupe ouvert est montré comme une sortie dont les membres partagent les frais.
  const counts = mesCounts(e);
  const cg = 'id' in vue && (vue.ecran === 'count' || vue.ecran === 'depense') ? counts.find((c) => c.id === vue.id && c.groupe && !c.supprime) : undefined;
  const gcg = cg && groupes.find((x) => x.id === cg.groupe);
  const gDe = (x: Sortie) => groupes.find((y) => y.id === x.groupe);
  // 🏨 : « Où on dort ? » de la sortie ouverte, sinon la recherche d'hébergement.
  const colonne = <Colonne plein={['groupe', 'conv', 'carnet', 'album'].includes(vue.ecran)} onClose={onClose} onToast={onToast} onTravel={onTravel} onAccount={onAccount} onLodging={() => (sortieIci ? setVue({ ecran: 'dodo', id: sortieIci, groupe: ici }) : onLodging())}
    onExpenses={() => setVue(sortieIci ? { ecran: 'count', id: sortieIci, groupe: ici } : { ecran: 'comptes', groupe: ici })}
    onPlanning={() => setVue({ ecran: 'plannings', groupe: ici && ici !== meTime?.id ? ici : undefined })}
    onAlbum={() => setVue({ ecran: 'albums', groupe: ici })}
    onSuperUser={() => setVue({ ecran: 'superUser' })} onBandeau={onBandeau}
    // 💬 : toujours la liste « Messages », même depuis un groupe ou une sortie (Seb, 27/11).
    onMessages={() => setVue({ ecran: 'messages', groupe: ici })}
    onAppel={() => {
      // 📞 : toute la bande de la sortie ouverte, sinon du groupe ouvert (spec §5.7).
      const x = sortieIci ? sorties.find((y) => y.id === sortieIci) : undefined;
      const gr = vue.ecran === 'groupe' || vue.ecran === 'conv' ? groupes.find((y) => y.id === vue.id) : undefined;
      // Par le vrai téléphone (Seb, 2/12) : on n'appelle qu'une personne ; à deux, directement, sinon on choisit qui.
      if (faconAppel() === 'telephone') {
        const autre = gr && aDeux(gr) && gr.nature !== 'support' ? autreDuDuo(gr, e) : undefined;
        if (autre?.telephone) { appelerAuTelephone(autre.telephone); return; }
        if (x) { setAppelerQui({ cle: `s:${x.id}`, ids: x.participants.map((b) => b.id) }); return; }
        if (gr && gr.nature === 'bande') { setAppelerQui({ cle: `g:${gr.id}`, ids: gr.membres.map((b) => b.id) }); return; }
      }
      if (x) appelerBande({ sortie: x.id }, x.nom, onToast);
      else if (gr && gr.nature !== 'me_time') appelerBande({ groupe: gr.id }, gr.nom, onToast);
      else setAppelerQui(true); // « Appeler qui ? » (Seb, 27/11)
    }} />;
  const album = sortieIci ? sorties.find((x) => x.id === sortieIci) : undefined;
  const caisse = album ?? (cg && gcg ? sortieDuCount(cg, gcg) : undefined);
  const retourPlannings = (gid?: string) => setVue({ ecran: 'plannings', groupe: gid });
  const pl = 'id' in vue && (vue.ecran === 'planning' || vue.ecran === 'dispos') ? plannings.find((x) => x.id === vue.id) : undefined;
  const remplir = (x: Planning) => setVue({ ecran: 'dispos', id: x.id, groupe: x.groupe });
  // Toute la messagerie coulisse : la liste des messages comme une conversation (Seb, 27/11).
  const coulisse = enConv || vue.ecran === 'messages' || vue.ecran === 'nouvelleConv' || vue.ecran === 'bud';
  return <div className={`buddies${coulisse ? ` bd-avec-poignee${cl.classe}` : ''}`} style={coulisse ? cl.style : undefined}>
    {coulisse && <div {...cl.prise} />}
    {colonne}
    {appelerQui && <AppelerQui onClose={() => setAppelerQui(false)} onToast={onToast} parTelephone={faconAppel() === 'telephone'}
      ici={appelerQui === true ? undefined : appelerQui} />}
    {fiche && <FicheBuddy b={fiche} onToast={onToast} onFermer={() => setFiche(null)} />}
    {vue.ecran === 'albums' ? <AlbumsChoix sorties={sorties.filter((x) => !vue.groupe || x.groupe === vue.groupe)} photos={photos} onClose={onClose} onToast={onToast}
      onOuvrir={(x) => setVue({ ecran: 'album', id: x.id, groupe: vue.groupe })}
      onRetour={() => setVue(vue.groupe ? { ecran: 'groupe', id: vue.groupe } : { ecran: 'liste' })} />
      : vue.ecran === 'comptes' ? (() => {
        const gi = groupes.find((x) => x.id === vue.groupe && x.nature !== 'me_time' && !aDeux(x));
        return <Comptes groupes={groupes.filter((x) => !vue.groupe || x.id === vue.groupe)} sorties={sorties.filter((x) => !vue.groupe || x.groupe === vue.groupe)}
          counts={counts} depenses={depenses} ici={gi} onClose={onClose}
          onOuvrir={(x) => setVue({ ecran: 'count', id: x.id, groupe: vue.groupe })}
          // ＋ Buddy count partout (Seb, 26/11) : dans un groupe, créé tout de suite au nom du groupe (« 2 », « 3 »… s'il
          // y en a déjà, renommable) ; hors d'un groupe, on choisit le groupe sur l'écran suivant.
          onNouveau={gi?.nature === 'bande' ? () => { setVue({ ecran: 'count', id: creerCount(gi.id, nomDeCount(gi, counts)), groupe: gi.id }); onToast('Buddy count de groupe créé', 2000); }
            : groupes.some((x) => x.nature === 'bande') ? () => setVue({ ecran: 'nvCount', groupe: '' }) : undefined}
          onNouveauSortie={sorties.some((x) => !vue.groupe || x.groupe === vue.groupe) ? () => setVue({ ecran: 'nvCountSortie', groupe: vue.groupe ?? '' }) : undefined}
          onRetour={() => setVue(vue.groupe ? { ecran: 'groupe', id: vue.groupe } : { ecran: 'liste' })} />;
      })()
      : vue.ecran === 'nvCount' ? <NouveauCount groupes={groupes.filter((x) => x.nature === 'bande')} depart={vue.groupe} onClose={onClose}
        onRetour={() => setVue({ ecran: 'comptes', groupe: vue.groupe || undefined })}
        onCreer={(gid, nom) => { setVue({ ecran: 'count', id: creerCount(gid, nom), groupe: gid }); onToast('Buddy count de groupe créé', 2000); }} />
      : vue.ecran === 'nvCountSortie' ? (() => {
        const ici = sorties.filter((x) => !vue.groupe || x.groupe === vue.groupe);
        const avec = new Set(sortiesAvecCount(ici, counts, depenses).map((x) => x.id));
        return <NouveauCountSortie sorties={ici.filter((x) => !avec.has(x.id)).sort((a, b) => b.debut.localeCompare(a.debut))} onClose={onClose}
          onRetour={() => setVue({ ecran: 'comptes', groupe: vue.groupe || undefined })}
          onChoix={(x) => { changerCount(x.id, counts.some((c) => c.sortie === x.id && c.supprime) ? { supprime: false } : {}); onToast('Buddy count de sortie créé', 2000); setVue({ ecran: 'count', id: x.id, groupe: vue.groupe || undefined }); }} />;
      })()
      : vue.ecran === 'superUser' ? <EspaceSuperUser e={e} onClose={onClose} onToast={onToast} onRetour={() => setVue({ ecran: 'liste' })}
        onOuvrir={(id) => setVue({ ecran: 'conv', id, retour: 'superUser' })} />
      : vue.ecran === 'messages' ? <Conversations groupes={groupes} sorties={sorties} onClose={onClose}
        onGroupe={(x) => setVue({ ecran: 'conv', id: x.id })} onSortie={(x) => ouvrir(x, true)} onContact={parlerA}
        onNouvelle={() => setVue({ ecran: 'nouvelleConv' })} onBud={() => setVue({ ecran: 'bud' })}
        onRetour={() => setVue(vue.groupe ? { ecran: 'groupe', id: vue.groupe } : { ecran: 'liste' })} />
      : vue.ecran === 'bud' ? <div className="bd-corps bd-corps-conv">
        {/* 🐻 Ma conversation perso avec Bud (Seb, 4/12) : dans mon Groupe perso, que le serveur crée au premier message. */}
        <div className="xp-head"><button onClick={() => setVue({ ecran: 'messages' })} aria-label="Retour">‹</button>
          <span className="bd-visage-bud" aria-hidden="true">🐻</span>
          <span className="bd-titre"><b>Bud</b><small>Rien que toi et lui</small></span>
          <button onClick={onClose} aria-label="Fermer">✕</button></div>
        <Conversation dest={{ groupe: meTime?.id ?? CONV_BUD }} membres={meTime?.membres ?? []} onToast={onToast} perso
          onSortie={(sid) => { const so = sorties.find((y) => y.id === sid); if (so) voir(so); }}
          onPoint={(p) => onCarte({ traces: [], point: p, cache: cache() })} onTrace={(t) => onCarte({ traces: [t], cache: cache() })} />
      </div>
      : vue.ecran === 'nouvelleConv' ? <NouvelleDiscussion onContact={parlerA} onNouveauGroupe={() => setVue({ ecran: 'nouveau' })} onClose={onClose}
        onRetour={() => setVue({ ecran: 'messages' })} />
      : enConv && 'id' in vue && groupes.some((x) => x.id === vue.id) ? (() => {
        const gc = groupes.find((x) => x.id === vue.id)!;
        return <div className="bd-corps bd-corps-conv">
          <div className="xp-head"><button onClick={() => setVue(aDeux(gc) ? { ecran: ('retour' in vue && vue.retour) || 'messages' } : { ecran: 'groupe', id: gc.id })} aria-label="Retour">‹</button>
            {aDeux(gc) && (() => {
              const autre = gc.nature !== 'support' ? autreDuDuo(gc, e) : undefined;
              const v = <Visage b={gc.nature === 'support' && !superUser() ? visageEquipe(gc) : autreDuDuo(gc, e) ?? { id: gc.id, nom: '?', photo: null }} taille={40} />;
              return autre ? <button className="bd-visage-bouton" aria-label={`Fiche de ${autre.pseudo}`} data-help="Voir sa fiche, l'appeler"
                onClick={() => setFiche(autre)}>{v}</button> : v;
            })()}
            <span className="bd-titre"><b>{nomDiscussion(gc, e)}</b>{gc.nature === 'support' ? <small>{superUser() ? relireAppareil(gc.nom) : 'Messages de l\'équipe, et tes questions'}</small> : <SousTitre g={gc} e={e} />}</span>
            <button onClick={onClose} aria-label="Fermer">✕</button></div>
          <Conversation dest={{ groupe: gc.id }} membres={gc.membres} onToast={onToast} onBuddy={gc.nature !== 'support' ? setFiche : undefined}
            joint={vue.ecran === 'conv' ? vue.joint : undefined}
            onAlbumSortie={(sid) => setVue({ ecran: 'album', id: sid })}
            onSortie={(sid) => { const so = sorties.find((y) => y.id === sid); if (so) voir(so); }}
            onPlanning={(id, remplir) => setVue({ ecran: remplir ? 'dispos' : 'planning', id, groupe: gc.id, conv: gc.id })}
            onNouveauPlanning={() => setVue({ ecran: 'nvPlanning', groupe: gc.id, poster: { groupe: gc.id } })}
            onPoint={(p) => onCarte({ traces: [], point: p, cache: cache() })} onTrace={(t) => onCarte({ traces: [t], cache: cache() })} />
        </div>;
      })()
      : vue.ecran === 'dodo' && album ? <OuOnDort x={album} hebergements={hebergements} onToast={onToast} onClose={onClose} onChercher={onLodging}
        onRetour={() => (album.fin < aujourdhui() ? setVue({ ecran: 'carnet', id: album.id, groupe: vue.groupe }) : ouvrir(album))} />
      : vue.ecran === 'count' && caisse ? (() => {
        const g = gDe(caisse);
        return <BuddyCount x={caisse} depenses={depenses} onClose={onClose} onToast={onToast} deGroupe={!!cg}
          onRenommer={cg ? (nom) => changerCount(caisse.id, { nom }) : undefined}
          onSupprimer={g && estAdmin(g, e) ? () => { changerCount(caisse.id, { supprime: true }); onToast(`Buddy count « ${caisse.nom} » supprimé`);
            setVue({ ecran: 'comptes', groupe: vue.groupe }); } : undefined}
          onDepense={(d) => setVue({ ecran: 'depense', id: caisse.id, depense: d, groupe: vue.groupe })}
          onRetour={() => setVue({ ecran: 'comptes', groupe: vue.groupe })} />;
      })()
      : vue.ecran === 'depense' && caisse ? <UneDepense key={vue.depense ?? 'nouvelle'} x={caisse} d={depenses.find((y) => y.id === vue.depense)}
        onToast={onToast} onClose={onClose} onFini={() => setVue({ ecran: 'count', id: caisse.id, groupe: vue.groupe })} />
      : vue.ecran === 'carnet' && album ? <UnCarnet x={album} depenses={depenses.filter((d) => d.sortie === album.id)}
        onCount={() => setVue({ ecran: 'count', id: album.id, groupe: vue.groupe })} photos={photos.filter((p) => p.sortie === album.id)}
        traces={traces.filter((t) => t.sortie === album.id)} onToast={onToast} onClose={onClose} onCarte={() => ouvrir(album)}
        onEcrire={() => setVue({ ecran: 'ecrire', id: album.id, groupe: vue.groupe })}
        onChanger={() => setVue({ ecran: 'album', id: album.id, groupe: vue.groupe, carnet: true })}
        onRetour={() => setVue(vue.groupe ? { ecran: 'groupe', id: vue.groupe } : { ecran: 'liste' })} />
      : vue.ecran === 'ecrire' && album ? <EcrireCarnet key={album.id} x={album} traces={traces.filter((t) => t.sortie === album.id)} onToast={onToast}
        onClose={onClose} onRetour={() => setVue({ ecran: 'carnet', id: album.id, groupe: vue.groupe })} />
      : vue.ecran === 'album' && album ? <UnAlbum x={album} carnet={vue.carnet} photos={photos.filter((p) => p.sortie === album.id)} onToast={onToast} onClose={onClose}
        onCarte={() => ouvrir(album)} onRetour={() => setVue(vue.carnet ? { ecran: 'carnet', id: album.id, groupe: vue.groupe } : { ecran: 'albums', groupe: vue.groupe })} />
      : vue.ecran === 'plannings' ? <Plannings plannings={plannings.filter((x) => !vue.groupe || x.groupe === vue.groupe)} groupes={groupes}
      ici={groupes.find((x) => x.id === vue.groupe && x.nature === 'bande')}
      onOuvrir={(id) => setVue({ ecran: 'planning', id, groupe: vue.groupe })} onRemplir={(id) => setVue({ ecran: 'dispos', id, groupe: vue.groupe })}
      onNouveau={() => setVue({ ecran: 'nvPlanning', groupe: vue.groupe })} onClose={onClose}
      onRetour={() => setVue(vue.groupe ? { ecran: 'groupe', id: vue.groupe } : { ecran: 'liste' })} />
      : vue.ecran === 'nvPlanning' ? <NouveauPlanning groupes={groupes} groupe={vue.groupe} onToast={onToast} onClose={onClose}
        onFini={(id) => {
          // Créé depuis 📎 d'une conversation : il part dans son fil, et on y revient (celui d'un groupe).
          if (vue.poster) {
            envoyerMessage(vue.poster, { nature: 'planning', planning: id, texte: vueSorties(lire()).plannings.find((x) => x.id === id)?.nom });
            void synchroniser().catch(() => undefined);
          }
          setVue(vue.poster?.groupe ? { ecran: 'conv', id: vue.poster.groupe } : { ecran: 'planning', id, groupe: vue.groupe });
        }} onRetour={() => (vue.poster?.groupe ? setVue({ ecran: 'conv', id: vue.poster.groupe }) : retourPlannings(vue.groupe))} />
      : vue.ecran === 'planning' && pl ? <UnPlanning p={pl} g={groupes.find((x) => x.id === pl.groupe)} sorties={sorties} onToast={onToast} onClose={onClose}
        onSortie={ouvrir} onRemplir={() => setVue({ ecran: 'dispos', id: pl.id, groupe: vue.groupe, conv: vue.conv })}
        onRetour={() => (vue.conv ? setVue({ ecran: 'conv', id: vue.conv }) : retourPlannings(vue.groupe))} />
      : vue.ecran === 'dispos' && pl ? <MesDispos p={pl} g={groupes.find((x) => x.id === pl.groupe)} onClose={onClose} onRetour={() => setVue({ ecran: 'planning', id: pl.id, groupe: vue.groupe, conv: vue.conv })} />
      : vue.ecran === 'nouveau' ? <Nouveau onToast={onToast} onFini={(id) => setVue({ ecran: 'groupe', id })} onRetour={() => setVue({ ecran: 'liste' })} onClose={onClose} />
      : vue.ecran === 'sortie' && vue.groupe !== SEUL && !groupes.some((x) => x.id === vue.groupe)
        ? <ChoixGroupe groupes={groupes.filter((x) => x.nature === 'bande')} onChoix={(id) => setVue({ ecran: 'sortie', groupe: id })}
          onSeul={() => setVue({ ecran: 'sortie', groupe: meTime?.id ?? SEUL })}
          onNouveau={() => setVue({ ecran: 'nouveau' })} onRetour={() => setVue({ ecran: 'liste' })} onClose={onClose} />
      : vue.ecran === 'sortie' ? <NouvelleSortie g={groupes.find((x) => x.id === vue.groupe) ?? groupeSeul()} onToast={onToast} onClose={onClose}
        onRetour={() => setVue(vue.groupe === SEUL ? { ecran: 'liste' } : { ecran: 'groupe', id: vue.groupe })}
        onFini={(id) => { const x = vueSorties(lire()).sorties.find((y) => y.id === id); if (x) ouvrir(x); }} />
      : g ? <UnGroupe g={g} plannings={plannings.filter((x) => x.groupe === g.id)} onRemplir={remplir} sorties={sorties.filter((x) => x.groupe === g.id)} traces={traces.filter((t) => t.groupe === g.id)}
        onToast={onToast} onOuvrir={voir} onTrace={(t) => onCarte({ traces: [t] })}
        onNouvelle={() => setVue({ ecran: 'sortie', groupe: g.id })} onRetour={() => setVue({ ecran: 'liste' })} onClose={onClose} />
        : <Liste e={e} groupes={groupes.filter((x) => !aDeux(x))} sorties={sorties} plannings={plannings} onRemplir={remplir} onOuvrir={(id) => setVue({ ecran: 'groupe', id })} onSortie={voir}
          onNouveau={() => setVue({ ecran: 'nouveau' })} onNouvelle={() => setVue({ ecran: 'sortie', groupe: '' })} onClose={onClose} onToast={onToast} />}
  </div>;
}

/** Sortie seul avant que le Groupe perso existe : le serveur le crée, sans nom, à la première (Seb, 26 novembre). */
const SEUL = 'seul';
const groupeSeul = (): Groupe => ({ id: SEUL, nom: '', nature: 'me_time', photo: null, modifie_le: '', membres: [], invitations: [] });

/** ＋ Sortie depuis la liste : seul, ou dans quel groupe ? */
/** Nom d'un nouveau Buddy count de groupe : le nom du groupe, puis « 2 », « 3 »… */
export function nomDeCount(g: Groupe, counts: { groupe?: string | null; supprime?: boolean }[]): string {
  const n = counts.filter((c) => c.groupe === g.id && !c.supprime).length;
  return n ? `${g.nom} ${n + 1}` : g.nom;
}

function ChoixGroupe({ groupes, onChoix, onSeul, onNouveau, onRetour, onClose }: {
  groupes: Groupe[]; onChoix: (id: string) => void; onSeul: () => void; onNouveau: () => void; onRetour: () => void; onClose: () => void;
}) {
  return <div className="bd-corps">
    <div className="xp-head">
      <button onClick={onRetour} aria-label="Retour">‹</button><h2>Nouvelle sortie</h2>
      <button onClick={onClose} aria-label="Fermer">✕</button>
    </div>
    <button className="bd-ligne" onClick={onSeul}>
      <Visage b={{ id: SEUL, pseudo: nomAffiche(), photo: lireCompte().profil?.photo ?? null }} taille={56} />
      <span className="bd-texte"><b>Seul</b><small>Mes sorties à moi</small></span>
    </button>
    <h3 className="bd-section">Dans quel groupe ?</h3>
    {groupes.map((g) => <button key={g.id} className="bd-ligne" onClick={() => onChoix(g.id)}>
      <Visage b={{ id: g.id, nom: g.nom, photo: g.photo }} taille={56} />
      <span className="bd-texte"><b>{g.nom}</b><small>{resume(g)}</small></span>
    </button>)}
    {!groupes.length && <p className="bd-vide">Pas encore de groupe : crée-le pour partir avec ta bande de copains.</p>}
    <span style={{ flex: 1 }} />
    <button className={groupes.length ? 'bd-grand' : 'primary bd-grand'} onClick={onNouveau}>＋ Groupe</button>
  </div>;
}

function Liste({ e, groupes, sorties, plannings, onRemplir, onOuvrir, onSortie, onNouveau, onNouvelle, onToast }: {
  e: Etat; groupes: Groupe[]; sorties: Sortie[]; plannings: Planning[]; onRemplir: (p: Planning) => void; onOuvrir: (id: string) => void; onSortie: (x: Sortie) => void;
  onNouveau: () => void; onNouvelle: () => void; onClose: () => void; onToast: (m: string) => void;
}) {
  const enAttente = e.attente.length;
  const haut = prochaine(sorties);
  const [groupesOuverts, setGroupesOuverts] = useState(() => { try { return localStorage.getItem('groupesOuverts') !== '0'; } catch { return true; } });
  const plierGroupes = (o: boolean) => { setGroupesOuverts(o); try { localStorage.setItem('groupesOuverts', o ? '1' : '0'); } catch { /* ignoré */ } };
  const suppression = useSuppression();
  const nomGroupe = (x: Sortie) => groupes.find((g) => g.id === x.groupe)?.nom ?? '';
  const ch = useChoix(e, groupes, onToast, suppression.supprimer);
  const [filtre, setFiltre] = useState<Filtre>(lireFiltre);
  const changerFiltre = (f: Filtre) => { setFiltre(f); try { localStorage.setItem('filtreSorties', JSON.stringify(f)); } catch { /* ignoré */ } };
  const filtrees = sorties.filter((x) => (!filtre.g.length || filtre.g.includes(x.groupe)) && (!filtre.a.length || filtre.a.includes(x.activite ?? '')));
  return <div className="bd-corps">
    {ch.barre}
    {/* Pas de « à jour à … » (Seb, 26 novembre) : seulement ce qui attend le réseau. */}
    {enAttente > 0 && <p className="hint">🕓 {enAttente} changement{enAttente > 1 ? 's' : ''} partira au retour du réseau</p>}
    {rejointsEnAttente(e).length > 0 && <div className="acc-bandeau orange"><span>🕓</span><span>Invitation reçue : tu entreras dans le groupe au retour du réseau.</span></div>}
    {invitationsRecues(e).map((i) => <div key={i.id} className="bd-recue">
      <Visage b={{ id: i.groupe, nom: i.nom, photo: i.photo }} taille={48} />
      <span className="bd-texte"><b>{i.nom}</b><small>{i.par.pseudo} t’invite dans ce groupe</small></span>
      <span className="bd-recue-boutons"><button className="primary" onClick={() => { rejoindre(i.code); void synchroniser().catch(() => undefined); onToast(`Tu entres dans « ${i.nom} »`); }}>Rejoindre</button>
      <button onClick={() => { refuserInvitation(i.id); onToast('Invitation refusée'); }}>Non merci</button></span>
    </div>)}
    {(e.demandes ?? []).map((d) => <div key={d.groupe} className="acc-bandeau orange"><span>🕓</span><span>Demande envoyée pour « {d.nom} » : un admin doit l'accepter.</span></div>)}
    {plannings.map((p) => <ARemplir key={p.id} p={p} avecNom onRemplir={() => onRemplir(p)} />)}
    {haut && <Affiche x={haut} onClick={() => onSortie(haut)} />}
    {/* Groupes repliables (Seb, 5/12) : replié, seul le groupe de la sortie en cours ou à venir reste ; choix gardé. */}
    <button className="bd-section bd-section-pli" aria-expanded={groupesOuverts} onClick={() => plierGroupes(!groupesOuverts)}>
      <span><span className="bd-annee-fleche">{groupesOuverts ? '▾' : '▸'}</span>Groupes</span>{!groupesOuverts && <small>{groupes.length}</small>}</button>
    {(groupesOuverts ? groupes : groupes.filter((g) => g.id === haut?.groupe)).map((g) => <button key={g.id} className={`bd-ligne${ch.choisi({ groupe: g }) ? ' choisi' : ''}`} onClick={() => onOuvrir(g.id)}
      {...(g.nature === 'bande' ? ch.appui({ groupe: g }) : {})}>
      {g.nature === 'me_time' ? <Visage b={{ id: g.id, pseudo: nomAffiche(), photo: lireCompte().profil?.photo ?? null }} taille={56} />
        : <Visage b={{ id: g.id, nom: g.nom, photo: g.photo }} taille={56} />}
      {/* Plus de « 1 buddy · 1 invitation envoyée » sous le nom (Seb, 26/11) : juste le nom. */}
      <span className="bd-texte"><b>{g.nature === 'me_time' ? 'Seul' : g.nom}</b></span>
      <small className="bd-quand">{g.attente ? '🕓' : quand(g.modifie_le)}</small>
    </button>)}
    {sorties.length > 0 && <FiltreSorties groupes={groupes} sorties={sorties} f={filtre} onF={changerFiltre} />}
    {sorties.length > 0 && !filtrees.length && <p className="bd-vide">Aucune sortie avec ce filtre</p>}
    <ParAnnee l={filtrees} rendu={(x) => <div key={x.id} className="bd-ligne-outils"><button className={`bd-ligne${ch.choisi({ sortie: x }) ? ' choisi' : ''}`}
      onClick={() => onSortie(x)} {...ch.appui({ sortie: x })}>
      <Carre x={x} />
      <span className="bd-texte"><b>{x.nom}</b><b className="bd-periode">{dates(x)}</b>
        <small>{x.activite && <span className="bd-act-petite">{ACTIVITY_ICON[x.activite as Activity]}</span>}{[nomGroupe(x), x.participants.length > 1 ? `${x.participants.length} partants` : ''].filter(Boolean).join(' · ')}</small></span>
      {x.attente && <small className="bd-quand">🕓</small>}
    </button></div>} />
    {suppression.bandeau}
    <span style={{ flex: 1 }} />
    <div className="bd-plus">
      <button className="primary" onClick={onNouveau}>
        <span className="bd-plus-texte"><b>＋ Groupe</b></span></button>
      <button className="primary" onClick={onNouvelle}>
        <span className="bd-plus-texte"><b>＋ Sortie</b></span></button>
    </div>
  </div>;
}

/** Activités d'une sortie : les icônes de la carte, avec leur mot dessous (Seb, 4/12 : « c'est marqué VTT, c'est très bien »). */
const ACTIVITE_MOT: Record<Activity, string> = { ski: 'Ski', vtt: 'VTT', route: 'Route', gravel: 'Gravel', rando: 'Rando' };
function Activites({ choix, onChoix }: { choix: string[]; onChoix: (a: Activity) => void }) {
  return <div className="bd-activites">{(Object.keys(ACTIVITE_MOT) as Activity[]).map((a) =>
    <button key={a} className={`bd-act${choix.includes(a) ? ' on' : ''}`} aria-pressed={choix.includes(a)} onClick={() => onChoix(a)}>
      <span className="bd-act-ico">{ACTIVITY_ICON[a]}</span><small>{ACTIVITE_MOT[a]}</small></button>)}</div>;
}
/** Dans « Modifier » d'une sortie : son activité, changée tout de suite. */
function ActiviteChoix({ x }: { x: Sortie }) {
  const [a, setA] = useState(x.activite ?? '');
  return <Activites choix={a ? [a] : []} onChoix={(n) => { const v = n === a ? '' : n; setA(v); changerActiviteSortie(x.id, v); }} />;
}

/**
 * Filtre des sorties (Seb, 4/12, maquette maquettes/sorties-filtres/maquette2.png) : un petit entonnoir à droite de
 * « Sorties » ; un toucher déplie les groupes et les activités, combinables. Replié avec un filtre : une pastille sur
 * l'entonnoir et une ligne discrète « La Ciotat · Ski · 4 sur 12 ✕ ». Le filtre est gardé sur le téléphone.
 */
type Filtre = { g: string[]; a: string[] };
function lireFiltre(): Filtre {
  try { const f = JSON.parse(localStorage.getItem('filtreSorties') ?? '') as Filtre; if (Array.isArray(f.g) && Array.isArray(f.a)) return f; } catch { /* rien */ }
  return { g: [], a: [] };
}
function FiltreSorties({ groupes, sorties, f, onF }: { groupes: Groupe[]; sorties: Sortie[]; f: Filtre; onF: (f: Filtre) => void }) {
  const [ouvert, setOuvert] = useState(false);
  // Tous les groupes, même sans sortie encore (Seb, 5/12 : « il ne montre pas tous les groupes »).
  const avec = groupes;
  const g = f.g.filter((id) => avec.some((x) => x.id === id));
  const n = g.length + f.a.length;
  const bascule = (l: string[], v: string) => (l.includes(v) ? l.filter((y) => y !== v) : [...l, v]);
  const nomG = (x: Groupe) => (x.nature === 'me_time' ? 'Seul' : x.nom);
  const vus = sorties.filter((x) => (!g.length || g.includes(x.groupe)) && (!f.a.length || f.a.includes(x.activite ?? ''))).length;
  return <>
    <div className="bd-section bd-sorties-titre"><span>Sorties</span>
      <button className={`bd-filtre${ouvert ? ' on' : ''}`} aria-label="Filtrer les sorties" aria-expanded={ouvert} onClick={() => setOuvert(!ouvert)}>
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 5h16l-6 7.5V19l-4 1.5v-8z" /></svg>
        {n > 0 && !ouvert && <i>{n}</i>}
      </button></div>
    {ouvert && <div className="bd-filtres">
      <button className="bd-filtres-fermer" aria-label="Fermer les filtres" onClick={() => setOuvert(false)}>✕</button>
      <div className="bd-filtres-rang">
        <button className={`bd-fpast${n === 0 ? ' on' : ''}`} onClick={() => onF({ g: [], a: [] })}>Toutes</button>
        {avec.map((x) => <button key={x.id} className={`bd-fpast${g.includes(x.id) ? ' on' : ''}`} onClick={() => onF({ ...f, g: bascule(g, x.id) })}>
          {x.nature === 'me_time' ? <Visage b={{ id: x.id, pseudo: nomAffiche(), photo: lireCompte().profil?.photo ?? null }} taille={34} />
            : <Visage b={{ id: x.id, nom: x.nom, photo: x.photo }} taille={34} />}{nomG(x)}</button>)}
      </div>
      <Activites choix={f.a} onChoix={(a) => onF({ ...f, a: bascule(f.a, a) })} />
    </div>}
    {n > 0 && !ouvert && <div className="bd-filtre-resume">
      <b>{[...avec.filter((x) => g.includes(x.id)).map(nomG), ...f.a.map((a) => ACTIVITE_MOT[a as Activity] ?? a)].join(' · ')}</b>
      <span> · {vus} sur {sorties.length}</span>
      <button aria-label="Enlever le filtre" onClick={() => onF({ g: [], a: [] })}>✕</button></div>}
  </>;
}

/**
 * Sorties rangées par année, pliables (Seb, 3/12, maquette maquettes/sorties-annees/) : une ligne par année avec le
 * nombre de sorties ; l'année en cours (et celles d'après) dépliée, les années d'avant pliées. Le choix de chacun est
 * gardé sur le téléphone. Pas de séparateur quand toutes les sorties sont de la même année.
 */
function ParAnnee({ l, rendu }: { l: Sortie[]; rendu: (x: Sortie) => React.ReactNode }) {
  const [choix, setChoix] = useState<Record<string, boolean>>(() => { try { return JSON.parse(localStorage.getItem('sortiesAnnees') ?? '{}') as Record<string, boolean>; } catch { return {}; } });
  const annees: string[] = [];
  for (const x of l) if (!annees.includes(x.debut.slice(0, 4))) annees.push(x.debut.slice(0, 4));
  if (annees.length < 2) return <>{l.map(rendu)}</>;
  annees.sort().reverse();
  const cette = aujourdhui().slice(0, 4);
  const ouverte = (a: string) => choix[a] ?? a >= cette;
  const basculer = (a: string) => {
    const c = { ...choix, [a]: !ouverte(a) };
    setChoix(c);
    try { localStorage.setItem('sortiesAnnees', JSON.stringify(c)); } catch { /* ignoré */ }
  };
  return <>{annees.map((a) => {
    const n = l.filter((x) => x.debut.startsWith(a));
    return <div key={a} className="bd-annee">
      <button className="bd-annee-titre" aria-expanded={ouverte(a)} onClick={() => basculer(a)}>
        <span className="bd-annee-fleche">{ouverte(a) ? '▾' : '▸'}</span><b>{a}</b><small>{n.length} sortie{n.length > 1 ? 's' : ''}</small>
      </button>
      {ouverte(a) && n.map(rendu)}
    </div>;
  })}</>;
}

function UnGroupe({ g, plannings, onRemplir, sorties, traces, onToast, onOuvrir, onTrace, onNouvelle, onRetour, onClose }: {
  g: Groupe; plannings: Planning[]; onRemplir: (p: Planning) => void; sorties: Sortie[]; traces: TraceBuddy[];
  onToast: (m: string) => void; onOuvrir: (x: Sortie) => void; onTrace: (t: TraceBuddy) => void; onNouvelle: () => void; onRetour: () => void; onClose: () => void;
}) {
  const [membres, setMembres] = useState(false);
  const [nommer, setNommer] = useState(false);
  const me = g.nature === 'me_time';
  const auj = aujourdhui();
  const avenir = sorties.filter((x) => x.fin >= auj).sort((a, b) => a.debut.localeCompare(b.debut));
  const souvenirs = sorties.filter((x) => x.fin < auj).sort((a, b) => b.debut.localeCompare(a.debut));
  const suppression = useSuppression();
  const e = useBuddies();
  const ch = useChoix(e, [g], onToast, suppression.supprimer);
  return <div className="bd-corps">
    {ch.barre}
    <div className="xp-head">
      <button onClick={onRetour} aria-label="Retour">‹</button>
      <span className="bd-titre" onClick={() => setNommer(!me)}><b>{me ? 'Seul' : g.nom}</b><small>{me ? 'Mes sorties à moi' : nbBuddies(g)}{g.attente ? ' · 🕓 en attente du réseau' : ''}</small></span>
      {!me && <button className="bd-crayon" onClick={() => setNommer(true)} aria-label={`Changer le nom de ${g.nom}`}><PencilIcon size={18} /></button>}
      <button onClick={onClose} aria-label="Fermer">✕</button>
    </div>
    {nommer && <FeuilleNom titre="Nom du groupe" nom={g.nom}
      onEnregistrer={(n) => renommerGroupe(g.id, n)} onFermer={() => setNommer(false)} onToast={onToast} />}
    {!me && <button className="bd-visages" onClick={() => setMembres(true)} aria-label="Les buddies">
      {g.membres.map((m) => <Visage key={m.id} b={m} taille={34} />)}
      {g.invitations.filter((i) => i.canal !== 'qr').map((i) => <span key={i.id} className="bd-invite-visage"><Visage b={{ id: i.id, nom: i.nom, photo: null }} taille={34} /></span>)}
      <span className="bd-ajout">＋</span>
    </button>}
    {!me && estAdmin(g, e) && (g.demandes ?? []).length > 0 && <div className="acc-bandeau orange" onClick={() => setMembres(true)}>
      <span>👋</span><span>{(g.demandes ?? []).length === 1 ? `${g.demandes![0].pseudo} demande à entrer` : `${g.demandes!.length} demandes pour entrer`} : toucher pour répondre</span></div>}
    {!me && <LigneAppel dest={{ groupe: g.id }} nom={g.nom} onToast={onToast} />}
    {plannings.map((p) => <ARemplir key={p.id} p={p} avecNom onRemplir={() => onRemplir(p)} />)}
    <h3 className="bd-section">À venir</h3>
    {avenir.length ? avenir.map((x) => <div key={x.id} className={`bd-affiche-outils${ch.choisi({ sortie: x }) ? ' choisi' : ''}`} {...ch.appui({ sortie: x })}>
      <Affiche x={x} onClick={() => onOuvrir(x)} /></div>)
      : <p className="bd-vide">Rien de prévu pour l’instant</p>}
    {/* Sorties passées, chacune sur toute la largeur (Seb, 26/11). */}
    {souvenirs.length > 0 && <><h3 className="bd-section">Sorties passées</h3>
      <div className="bd-passees"><ParAnnee l={souvenirs} rendu={(x) => <div key={x.id} className={`bd-affiche-outils${ch.choisi({ sortie: x }) ? ' choisi' : ''}`} {...ch.appui({ sortie: x })}>
        <Affiche x={x} petite onClick={() => onOuvrir(x)} /></div>} /></div></>}
    {suppression.bandeau}
    {/* Plus de « Traces partagées » ici : les traces se partagent dans le chat pour l’instant (Seb, 26/11). */}
    <span style={{ flex: 1 }} />
    <div className="bd-plus">
      <button className="primary" onClick={onNouvelle}>
        <span className="bd-plus-texte"><b>＋ Sortie</b></span></button>
    </div>
    {membres && <Membres g={g} onToast={onToast} onFermer={() => setMembres(false)} onParti={onRetour} />}
  </div>;
}

/**
 * Inviter un buddy qui a déjà un compte (§7.37) : ceux de mes autres groupes, ou quelqu'un par son pseudo exact (pas
 * d'annuaire de tous les comptes). Il reçoit l'invitation dans l'appli et choisit Rejoindre ou Non merci.
 */
function InviterUnBuddy({ deja, onChoisi, onFermer }: { deja: Set<string>; onChoisi: (b: Buddy) => void; onFermer: () => void }) {
  const [cherche, setCherche] = useState('');
  const q = cherche.trim().toLowerCase();
  const mes = contacts().filter((c) => !deja.has(c.b.id) && !estBloque(c.b.id));
  const l = mes.filter((c) => !q || c.b.pseudo.toLowerCase().includes(q));
  for (const b of usePseudo(q)) if (!l.some((c) => c.b.id === b.id) && !deja.has(b.id) && !estBloque(b.id)) l.push({ b, bandes: ['trouvé par son pseudo'] });
  return <div className="bd-voile" onClick={onFermer}><div className="bd-feuille" onClick={(ev) => ev.stopPropagation()}>
    <h3>Inviter un buddy</h3>
    <input className="bd-cherche" type="search" value={cherche} onChange={(ev) => setCherche(ev.target.value)} placeholder="Son pseudo" autoFocus />
    {l.map((c) => <button key={c.b.id} className="bd-ligne petite" onClick={() => onChoisi(c.b)}>
      <Visage b={c.b} /><span className="bd-texte"><b>{c.b.pseudo}</b><small>{c.bandes.join(', ')}</small></span>
    </button>)}
    {!l.length && <p className="hint">{q ? 'Personne avec un pseudo qui commence ainsi.' : 'Tape le pseudo de ton copain : il le voit dans son profil.'}</p>}
    <CroixFermer onClick={onFermer} />
  </div></div>;
}

/** Les buddies d'un groupe (toucher les visages) : inviter, nommer admin, retirer, quitter (spec §5.3, rôles §7.17). */
function Membres({ g, onToast, onFermer, onParti }: { g: Groupe; onToast: (m: string) => void; onFermer: () => void; onParti: () => void }) {
  const e = lire();
  const admin = estAdmin(g, e);
  const principal = estAdminPrincipal(g, e);
  // Un admin (ou le Super User) retire un membre ; un admin, seul l'admin principal (ou le Super User) le retire ;
  // l'admin principal, personne.
  const retirable = (b: Buddy) => b.role === 'admin_principal' ? false : superUser() || (b.role === 'admin' ? principal : admin);
  const [choisi, setChoisi] = useState<Buddy | null>(null);
  const [aRetirer, setARetirer] = useState<Buddy | null>(null);
  // Appui long sur un buddy, comme WhatsApp (Seb, 27/11) : même menu qu'un appui normal.
  const t = useRef<number | undefined>(undefined);
  const arreter = () => clearTimeout(t.current);
  const appuiLong = (b: Buddy) => ({
    onPointerDown: () => { arreter(); t.current = window.setTimeout(() => { setChoisi(b); navigator.vibrate?.(20); }, 550); },
    onPointerUp: arreter, onPointerLeave: arreter, onPointerCancel: arreter,
    onContextMenu: (ev: React.MouseEvent) => ev.preventDefault(),
  });
  const [aSignaler, setASignaler] = useState<Buddy | null>(null);
  const moi = (b: Buddy) => b.id === e.moi || b.id === 'moi';
  return <div className="bd-voile" onClick={onFermer}><div className="bd-feuille" onClick={(ev) => ev.stopPropagation()}>
    <h3>Inviter mes copains</h3>
    <Inviter nomGroupe={g.nom} liens={g.invitations} membres={g.membres.map((m) => m.id)} onToast={onToast}
      onInvite={(i) => { inviter(g.id, i); if (i.canal !== 'qr' && i.canal !== 'buddy') onToast(`Invitation envoyée à ${i.nom}`); }} />
    {(g.demandes ?? []).length > 0 && <>
      <h3>Demandent à entrer</h3>
      {(g.demandes ?? []).map((d) => <div key={d.id} className="bd-ligne petite">
        <Visage b={d} /><span className="bd-texte"><b>{d.pseudo}</b><small>{admin ? 'par le lien du groupe' : 'attend un admin'}</small></span>
        {admin && <button className="bd-accepter" onClick={() => { accepterDemande(g.id, d.id, true); onToast(`${d.pseudo} entre dans le groupe`); }}>Accepter</button>}
        {admin && <button aria-label={`Refuser ${d.pseudo}`} onClick={() => { accepterDemande(g.id, d.id, false); onToast(`Demande de ${d.pseudo} refusée`); }}>✕</button>}
      </div>)}
    </>}
    <h3>Dans le groupe</h3>
    {g.membres.map((m) => <button key={m.id} className="bd-ligne petite" disabled={moi(m)} onClick={() => setChoisi(m)} {...appuiLong(m)}>
      <Visage b={m} /><span className="bd-texte"><b>{m.pseudo}{moi(m) ? ' (toi)' : ''}</b>{m.role === 'admin_principal' ? <small>admin principal</small> : m.role === 'admin' && <small>admin</small>}</span>
    </button>)}
    {g.invitations.filter((i) => i.canal !== 'qr').map((i) => <div key={i.id} className="bd-ligne petite bd-invite">
      <Visage b={{ id: i.id, nom: i.nom, photo: null }} /><span className="bd-texte"><b>{i.nom}</b><small>{i.contact}</small></span>
      <EtatInvitation i={i} />
      <button aria-label="Annuler l'invitation" onClick={() => annulerInvitation(i.id)}>✕</button>
    </div>)}
    {choisi && <div className="bd-actions">
      <b>{choisi.pseudo}</b>
      {/* Son numéro, s'il le montre à ses buddies (Seb, 2/12) : le téléphone s'ouvre, numéro déjà tapé. */}
      {choisi.telephone && <button data-help="Appeler ce buddy par le téléphone" onClick={() => { appelerAuTelephone(choisi.telephone!); setChoisi(null); }}>
        {trait(TEL)} Appeler {choisi.pseudo}</button>}
      {principal && choisi.role === 'membre' && <button onClick={() => { nommerAdmin(g.id, choisi.id); setChoisi(null); }}>Nommer admin</button>}
      {principal && choisi.role === 'admin' && <button onClick={() => { retirerAdmin(g.id, choisi.id); setChoisi(null); }}>N'est plus admin</button>}
      {principal && <button onClick={() => { transmettre(g.id, choisi.id); setChoisi(null); onToast(`${choisi.pseudo} devient admin principal`); }}>
        Lui passer mon rôle d'admin principal</button>}
      {retirable(choisi) && <button className="danger" onClick={() => { setARetirer(choisi); setChoisi(null); }}>Retirer du groupe</button>}
      {/* 🚩🚫 Pour tout le monde (Play Store) : signaler ou bloquer un buddy sans passer par un message. */}
      <button onClick={() => { setASignaler(choisi); setChoisi(null); }}><FlagIcon size={20} /> Signaler {choisi.pseudo}</button>
      {estBloque(choisi.id, e)
        ? <button onClick={() => { debloquer(choisi.id); setChoisi(null); onToast(`${choisi.pseudo} est débloqué`); }}><BlockIcon size={20} /> Débloquer {choisi.pseudo}</button>
        : <button className="danger" onClick={() => { bloquer(choisi); setChoisi(null); void synchroniser().catch(() => undefined); onToast(`${choisi.pseudo} est bloqué`); }}>
          <BlockIcon size={20} /> Bloquer {choisi.pseudo}</button>}
      {/* Super User : SCAN 25 dans la version Play Store, pour les membres de l'asso une fois l'accord de l'IGN reçu. */}
      {superUser() && (e.scan25_ids ?? []).includes(choisi.id)
        ? <button onClick={() => { donnerScan25(choisi.id, false); void synchroniser().catch(() => undefined); setChoisi(null); onToast(`${choisi.pseudo} n'a plus le SCAN 25`); }}>Retirer le SCAN 25</button>
        : superUser() && <button onClick={() => { donnerScan25(choisi.id, true); void synchroniser().catch(() => undefined); setChoisi(null); onToast(`${choisi.pseudo} a le SCAN 25`); }}>Donner le SCAN 25</button>}
      <CroixFermer onClick={() => setChoisi(null)} />
    </div>}
    {aRetirer && <div className="bd-voile" onClick={() => setARetirer(null)}><div className="bd-feuille" onClick={(ev) => ev.stopPropagation()}>
      <h3>Retirer {aRetirer.pseudo} du groupe ?</h3>
      <p>{aRetirer.pseudo} ne verra plus « {g.nom} » ni ses sorties.</p>
      <button className="stop" onClick={() => { retirer(g.id, aRetirer.id); onToast(`${aRetirer.pseudo} est retiré du groupe`); setARetirer(null); }}>Retirer du groupe</button>
      <CroixFermer onClick={() => setARetirer(null)} />
    </div></div>}
    {aSignaler && <Signaler buddy={aSignaler} onFermer={() => setASignaler(null)} onFait={(t) => { setASignaler(null); onToast(t); }} />}
    <button className="acc-deco" onClick={() => {
      if (!confirm(`Quitter « ${g.nom} » ?`)) return;
      quitter(g.id); onToast(`Tu as quitté « ${g.nom} »`); onParti();
    }}>Quitter le groupe</button>
    <button onClick={onFermer}>Fermer</button>
  </div></div>;
}

/**
 * La fiche d'un buddy (Seb, 2/12) : sa pastille en grand, son nom, ses groupes, et Appeler (par le téléphone ou par
 * l'appli, selon « Mes appels » du profil ; par l'appli s'il ne montre pas son numéro).
 */
function FicheBuddy({ b, onToast, onFermer }: { b: Buddy; onToast: (m: string) => void; onFermer: () => void }) {
  const e = useBuddies();
  const moi = b.id === e.moi || b.id === 'moi';
  const c = contacts(e).find((x) => x.b.id === b.id);
  const tel = (c?.b.telephone ?? b.telephone) || undefined;
  const parTel = faconAppel() === 'telephone' && !!tel;
  const [aSignaler, setASignaler] = useState(false);
  const appelerLui = () => {
    onFermer();
    if (parTel) { appelerAuTelephone(tel!); return; }
    void ouvrirDuo(b).then((id) => appelerBande({ groupe: id }, b.pseudo, onToast)).catch((err: Error) => onToast(err.message));
  };
  if (aSignaler) return <Signaler buddy={b} onFermer={onFermer} onFait={(t) => { onFermer(); onToast(t); }} />;
  return <div className="bd-voile" onClick={onFermer}><div className="bd-feuille bd-fiche" onClick={(ev) => ev.stopPropagation()}>
    <Visage b={b} taille={96} />
    <h3>{b.pseudo}</h3>
    {c && <p className="hint">{c.bandes.join(', ')}</p>}
    {!moi && <button className="primary" data-help="Appeler ce buddy" onClick={appelerLui}>{trait(TEL)} Appeler
      <small>{parTel ? ' par le téléphone' : ' par l’appli'}</small></button>}
    {!moi && <button onClick={() => setASignaler(true)}><FlagIcon size={20} /> Signaler {b.pseudo}</button>}
    {!moi && (estBloque(b.id, e)
      ? <button onClick={() => { debloquer(b.id); onFermer(); onToast(`${b.pseudo} est débloqué`); }}><BlockIcon size={20} /> Débloquer {b.pseudo}</button>
      : <button className="danger" onClick={() => { bloquer(b); onFermer(); void synchroniser().catch(() => undefined); onToast(`${b.pseudo} est bloqué`); }}>
        <BlockIcon size={20} /> Bloquer {b.pseudo}</button>)}
    <button onClick={onFermer}>Fermer</button>
  </div></div>;
}

function ChoixPhoto({ photo, onPhoto, onToast, grand = false }: { photo: string | null; onPhoto: (p: string) => void; onToast: (m: string) => void; grand?: boolean }) {
  const fichier = useRef<HTMLInputElement>(null);
  return <>
    {grand
      ? <button className="bd-bandeau-photo" onClick={() => fichier.current?.click()} style={photo ? { background: `center/cover url("${photo}")` } : undefined}>
        <span>📷 {photo ? 'Changer' : 'Une photo'}</span></button>
      : <button className="bd-photo" onClick={() => fichier.current?.click()} aria-label="Photo">{photo ? <img src={photo} alt="" /> : '📷'}</button>}
    <input ref={fichier} type="file" accept="image/*" hidden onChange={(ev) => {
      const f = ev.target.files?.[0]; if (f) void reduire(f).then(onPhoto).catch(() => onToast('Photo illisible'));
    }} />
  </>;
}

/** Nouveau groupe (écran 20) : photo, nom, invitations, puis « Créer le groupe ». */
function Nouveau({ onToast, onFini, onRetour, onClose }: { onToast: (m: string) => void; onFini: (id: string) => void; onRetour: () => void; onClose: () => void }) {
  const [nom, setNom] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [invites, setInvites] = useState<NouvelleInvitation[]>([]);
  const compte = lireCompte();
  const creer = () => {
    try {
      const id = creerGroupe(nom, photo, invites);
      onToast(navigator.onLine ? `« ${nom.trim()} » est créé` : `« ${nom.trim()} » est créé sur ton téléphone ; il partira au retour du réseau`);
      onFini(id);
    } catch (err) { onToast(String((err as Error).message)); }
  };
  return <div className="bd-corps">
    <div className="xp-head">
      <button onClick={onRetour} aria-label="Retour">‹</button><h2>Nouveau groupe</h2>
      <button onClick={onClose} aria-label="Fermer">✕</button>
    </div>
    <ChoixPhoto photo={photo} onPhoto={setPhoto} onToast={onToast} />
    <input className="bd-nom" value={nom} maxLength={80} placeholder="Nom du groupe" onChange={(ev) => setNom(ev.target.value)} />
    <h3 className="bd-section">Inviter mes copains</h3>
    <Inviter nomGroupe={nom} liens={invites} onToast={onToast}
      onInvite={(i) => setInvites((l) => [...l, i])} />
    <h3 className="bd-section">Dans le groupe <small>{1 + invites.filter((i) => i.canal !== 'qr').length} buddies</small></h3>
    <div className="bd-ligne petite"><Visage b={{ id: 'moi', pseudo: nomAffiche(compte), photo: compte.profil?.photo ?? null }} />
      <span className="bd-texte"><b>{nomAffiche(compte)} (toi)</b><small>crée le groupe</small></span></div>
    {invites.filter((i) => i.canal !== 'qr').map((i) => <div key={i.code} className="bd-ligne petite bd-invite">
      <Visage b={{ id: i.code, nom: i.nom, photo: null }} /><span className="bd-texte"><b>{i.nom}</b><small>{i.contact}</small></span>
      <small className="bd-etat">{i.canal === 'mail' ? '✉️ mail à envoyer' : CANAL[i.canal]}</small></div>)}
    <p className="hint">Ils reçoivent un lien : il installe l'appli et les fait entrer dans le groupe.</p>
    <span style={{ flex: 1 }} />
    <button className="primary bd-grand" disabled={!nom.trim()} onClick={creer}>Créer le groupe</button>
  </div>;
}

/**
 * Nouvelle sortie (écran 21) : elle naît quand on est sûr de partir. Dans un groupe, tout le monde est
 * coché, on décoche ceux qui ne viennent pas ; dans Me Time, on invite un ou deux copains à l'unité.
 */
function NouvelleSortie({ g, onToast, onFini, onRetour, onClose }: {
  g: Groupe; onToast: (m: string) => void; onFini: (id: string) => void; onRetour: () => void; onClose: () => void;
}) {
  const me = g.nature === 'me_time';
  const [nom, setNom] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [debut, setDebut] = useState(aujourdhui());
  const [fin, setFin] = useState(aujourdhui());
  const [lieu, setLieu] = useState('');
  const [activite, setActivite] = useState<string>(loadActivity);
  const [qui, setQui] = useState<Set<string>>(() => new Set(g.membres.map((m) => m.id)));
  const [invites, setInvites] = useState<NouvelleInvitation[]>([]);
  const moiId = lire().moi ?? 'moi';
  const creer = () => {
    try {
      const id = creerSortie({ groupe: g.id, nom, photo, debut, fin, lieu, activite, participants: [...qui].filter((x) => x !== moiId) }, invites);
      onToast(navigator.onLine ? `« ${nom.trim()} » est créé` : `« ${nom.trim()} » est créé sur ton téléphone ; il partira au retour du réseau`);
      onFini(id);
    } catch (err) { onToast(String((err as Error).message)); }
  };
  return <div className="bd-corps">
    <div className="xp-head">
      <button onClick={onRetour} aria-label="Retour">‹</button><h2>Nouvelle sortie</h2>
      <button onClick={onClose} aria-label="Fermer">✕</button>
    </div>
    <ChoixPhoto grand photo={photo} onPhoto={setPhoto} onToast={onToast} />
    <input className="bd-nom" value={nom} maxLength={80} placeholder="Week-end Queyras" onChange={(ev) => setNom(ev.target.value)} />
    <h3 className="bd-section">Quand</h3>
    <div className="bd-dates">
      <label>du<input type="date" value={debut} onChange={(ev) => { setDebut(ev.target.value); if (fin < ev.target.value) setFin(ev.target.value); }} /></label>
      <label>au<input type="date" value={fin} min={debut} onChange={(ev) => setFin(ev.target.value)} /></label>
    </div>
    <h3 className="bd-section">Activité</h3>
    <Activites choix={activite ? [activite] : []} onChoix={(a) => setActivite(a === activite ? '' : a)} />
    <h3 className="bd-section">Avec qui <small>{me ? 'Seul' : `${g.nom} · ${qui.size} sur ${g.membres.length}`}</small></h3>
    {me ? <>
      <Inviter sortie nomGroupe={nom} liens={invites} onToast={onToast} onInvite={(i) => setInvites((l) => [...l, i])} />
      {invites.filter((i) => i.canal !== 'qr').map((i) => <div key={i.code} className="bd-ligne petite bd-invite">
        <Visage b={{ id: i.code, nom: i.nom, photo: null }} /><span className="bd-texte"><b>{i.nom}</b><small>{i.contact}</small></span>
        <small className="bd-etat">{i.canal === 'mail' ? '✉️ mail à envoyer' : CANAL[i.canal]}</small></div>)}
      {!invites.length && <p className="hint">Seul, ou invite un ou deux copains à cette sortie, sans créer de groupe.</p>}
    </> : <div className="bd-qui">
      {g.membres.map((m) => <button key={m.id} className={qui.has(m.id) ? 'oui' : ''} disabled={m.id === moiId}
        onClick={() => setQui((q) => { const n = new Set(q); if (n.has(m.id)) n.delete(m.id); else n.add(m.id); return n; })}>
        <Visage b={m} taille={48} /><small>{qui.has(m.id) ? '✓' : '—'}</small></button>)}
    </div>}
    <h3 className="bd-section">Où <small>facultatif</small></h3>
    <input value={lieu} maxLength={120} placeholder="📍 Ceillac, Queyras" onChange={(ev) => setLieu(ev.target.value)} />
    <span style={{ flex: 1 }} />
    <button className="primary bd-grand" disabled={!nom.trim()} onClick={creer}>Créer la sortie</button>
  </div>;
}

// ------------------------------------------------------------------ sur la carte (écran 4)

/** Haut et bas de la carte d'une sortie : ‹ nom et dates en haut, bandeau rabattable en bas. */
export function BandeauSortie({ x, traces, parler, onRetour, onFermer, onAlbum, onCarnet, onCount, onDodo, onPlanning, onNouveauPlanning, onToast, map }: {
  /** 📅 Un planning du fil (§7.28) : l'ouvrir (ou mes dispos), en créer un pour ce fil. */
  onPlanning?: (id: string, remplir?: boolean) => void; onNouveauPlanning?: () => void;
  /** ✕ du panneau (Seb, 27/11) : le panneau disparaît, on reste sur la carte. */
  onFermer: () => void;
  x: Sortie; traces: TraceBuddy[]; parler?: boolean; onRetour: () => void; onAlbum: () => void; onCarnet: () => void; onCount: () => void; onDodo: () => void;
  onToast: (m: string) => void; map: MlMap | null;
}) {
  // Bandeau réglé par la poignée (useSheet) : replié = cran réduit.
  const sheet = useSheet('buddyTime', { masque: false });
  const replie = sheet.cran === 0;
  const setReplie = (v: boolean) => sheet.setCran(v ? 0 : 1);
  // 💬 Écrans 6 et 24 : la conversation de la sortie, carte au-dessus ; repliée, seulement les derniers mots.
  const [msg, setMsg] = useState(!!parler);
  const [point, setPoint] = useState<{ lon: number; lat: number; nom: string } | null>(null);
  // 📍 Écran 15 : la position des buddies, à la place du bandeau (pendant la sortie).
  const [pos, setPos] = useState(false);
  const rs = useReperes(x);
  const visibles = nombreVisibles(rs);
  const eb = useBuddies();
  const v = vueSorties(eb);
  const photos = v.photos.filter((p) => p.sortie === x.id);
  const dernier = fil({ sortie: x.id }, v.messages, v.traces, v.hebergements).at(-1);
  const nouveaux = nonLus(eb, x.id, v.messages);
  const nomDe = (id: string) => x.participants.find((p) => p.id === id)?.pseudo ?? '?';
  const voirTrace = (t: TraceBuddy) => {
    setReplie(true);
    const lons = t.ligne.map((p) => p[0]), lats = t.ligne.map((p) => p[1]);
    map?.fitBounds([[Math.min(...lons), Math.min(...lats)], [Math.max(...lons), Math.max(...lats)]], { padding: 70, maxZoom: 15, duration: 600 });
  };
  const depense = v.depenses.filter((d) => d.sortie === x.id && !d.remb).reduce((n, d) => n + d.montant, 0);
  const hebergements = v.hebergements.filter((h) => h.sortie === x.id);
  const retenu = hebergements.find((h) => h.retenu);
  const auteurs = new Set(photos.map((p) => p.par.id)).size;
  const km = traces.reduce((n, t) => n + longueur(t.ligne), 0) / 1000;
  const venir = x.fin >= aujourdhui();
  // ✏ Toucher le nom pour le changer (Seb, 25 novembre) : le nom à jour vient du stockage, pas de la copie ouverte.
  const nom = v.sorties.find((y) => y.id === x.id)?.nom ?? x.nom;
  const [titre, setTitre] = useState<string | null>(null);
  const valider = () => {
    try { if (titre !== null && titre.trim() !== nom) renommerSortie(x.id, titre); setTitre(null); } catch (err) { onToast((err as Error).message); }
  };
  // Poubelle (Seb, 25 novembre) : pour celui qui l'a créé ou un admin du groupe. Supprimé tout de suite,
  // « Annuler » 10 secondes (le serveur garde tout), puis retour aux Buddies.
  const [supprime, setSupprime] = useState<Sortie | null>(null);
  const minuteur = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (minuteur.current) clearTimeout(minuteur.current); }, []);
  const supprimer = () => {
    setSupprime(v.sorties.find((y) => y.id === x.id) ?? x);
    supprimerSortie(x.id);
    minuteur.current = setTimeout(onRetour, 10000);
  };
  const annulerSuppression = () => {
    if (minuteur.current) clearTimeout(minuteur.current);
    if (supprime) remettreSortie(supprime);
    setSupprime(null);
  };
  if (supprime) return <>
    <div className="bd-carte-haut">
      <span className="bd-texte"><b>{nom}</b><small>Sortie supprimé</small></span>
    </div>
    <div className="bd-carte-bas"><div className="bd-bandeau">Sortie supprimé
      <button className="bd-lien" onClick={annulerSuppression}>Annuler</button></div></div>
  </>;
  if (titre !== null) return <>
    <div className="bd-carte-haut">
      <button onClick={() => setTitre(null)} aria-label="Annuler">✕</button>
      <input className="bd-titre" value={titre} maxLength={80} autoFocus aria-label="Nom de la sortie"
        onChange={(ev) => setTitre(ev.target.value)} onKeyDown={(ev) => { if (ev.key === 'Enter') valider(); }} />
      <button className="primary" onClick={valider} aria-label="Valider le nom">✓</button>
    </div>
  </>;
  return <>
    <div className="bd-carte-haut">
      <span className="bd-texte" onClick={() => setTitre(nom)}><b>{nom}</b><small>{pos ? `📍 ${visibles || 'aucun'} ${visibles > 1 ? 'buddies visibles' : 'buddy visible'}`
        : msg ? `💬 ${x.participants.length} ${x.participants.length > 1 ? 'buddies' : 'buddy'} + Bud` : `${dates(x)}${x.lieu ? ` · ${x.lieu}` : ''}`}</small></span>
      <button onClick={() => setTitre(nom)} aria-label="Changer le nom"><PencilIcon size={18} /></button>
      {peutSupprimer(x, eb) && <button onClick={supprimer} aria-label="Supprimer la sortie"><TrashIcon size={18} /></button>}
    </div>
    <div className={`bd-carte-bas${replie && !msg ? ' replie' : ''}${msg ? ' bd-mc-msg' : ''}${sheet.classe}`}>
      <div {...sheet.prise} aria-label="Régler la hauteur du bandeau"><div className="handle" /></div>
      {msg && <>
        {/* À qui j'écris (Seb, 3/12 : « Messagerie » seul ne disait pas où on est) : la sortie, ses visages et leurs noms. */}
        {!replie && <div className="bd-entre bd-conv-qui">
          <span className="bd-conv-visages">{x.participants.slice(0, 4).map((p) => <Visage key={p.id} b={p} taille={30} />)}</span>
          {/* « Sortie Ristolas », ses dates (24-25/01/2026) et qui en est (Seb, 3/12). */}
          <span className="bd-texte"><b>Sortie {nom}</b>
            <small>{dates(x)} · avec {x.participants.filter((p) => p.id !== eb.moi && p.id !== 'moi').map((p) => p.pseudo).join(', ') || 'personne pour l’instant'}</small></span>
          <button className="bd-lien" onClick={() => { setMsg(false); setPoint(null); }}>Retour</button></div>}
        <Conversation dest={{ sortie: x.id }} membres={x.participants} sortie={x} court={replie} onToast={onToast}
          onPoint={(p) => { setPoint(p); setReplie(true); }} onTrace={voirTrace} onPhoto={onAlbum} onPlanning={onPlanning} onNouveauPlanning={onNouveauPlanning} onAlbumSortie={(sid, code) => { if (sid === x.id) onAlbum(); else window.open(`${API_URL}/a/${code}`, '_system'); }}
          onHebergement={(h) => (h.lon != null && h.lat != null ? (setPoint({ lon: h.lon, lat: h.lat, nom: h.nom }), setReplie(true)) : onDodo())} />
      </>}
      {!replie && pos && !msg && <>
        <div className="bd-entre"><b className="bd-gros">📍 Position des buddies</b><button className="bd-lien" onClick={() => setPos(false)}>Retour</button></div>
        <BandePositions x={x} onToast={onToast} />
      </>}
      {!replie && !pos && !msg && <>
        <div className="bd-entre bd-carte-titre"><b className="bd-carte-quand">{quandSortie(x)}</b>
          <button className="bd-fermer" onClick={onFermer} aria-label="Fermer le panneau de la sortie">✕</button></div>
        <div className="bd-carte-qui">
          {x.participants.map((p) => <Visage key={p.id} b={p} taille={30} />)}
          <small>{x.participants.length} partant{x.participants.length > 1 ? 's' : ''}{x.invitations.length ? ` · ${x.invitations.filter((i) => i.canal !== 'qr').map((i) => `${i.nom} ?`).join(' · ')}` : ''}</small>
        </div>
        <div className="bd-chiffres">
          <span><b>{traces.length ? `${km.toFixed(km < 10 ? 1 : 0)} km` : '—'}</b><small>{traces.length > 1 ? `${traces.length} traces` : 'parcours'}</small></span>
          <span><b>{venir ? Math.max(0, joursAvant(x)) : '✓'}</b><small>{venir ? 'jours avant' : 'sortie passée'}</small></span>
          <button className="bd-chiffre-count" onClick={onCount}><b>💶 {depense ? euros(depense) : '＋'}</b><small>{depense ? `à ${x.participants.length}` : 'Buddy count'}</small></button>
        </div>
        {x.participants.length > 1 && <button className="bd-ligne bd-pos-acces" onClick={() => setMsg(true)}>
          <span className="bd-icone">💬</span>
          <span className="bd-texte"><b>Messagerie{nouveaux ? ` · ${nouveaux} nouveau${nouveaux > 1 ? 'x' : ''}` : ''}</b>
            <small>{dernier ? apercu(dernier, nomDe, eb.moi ?? 'moi') : 'écrire aux buddies'}</small></span>
          <span className="bd-fleche">›</span>
        </button>}
        {x.participants.length > 1 && <LigneAppel dest={{ sortie: x.id }} nom={x.nom} onToast={onToast} />}
        {venir && <button className="bd-ligne bd-pos-acces" onClick={onDodo}>
          <span className="bd-icone">🏨</span>
          <span className="bd-texte"><b>{retenu ? `${retenu.nom} ✅` : 'Où on dort ?'}</b>
            <small>{retenu ? prixHebergement(retenu) : hebergements.length ? `${hebergements.length} idée${hebergements.length > 1 ? 's' : ''} · mettez vos ♥` : 'proposer un hébergement'}</small></span>
          <span className="bd-fleche">›</span>
        </button>}
        {pendant(x, aujourdhui()) && <button className="bd-ligne bd-pos-acces" onClick={() => setPos(true)}>
          <span className="bd-icone">📍</span>
          <span className="bd-texte"><b>Position des buddies</b><small>{visibles ? `${visibles} visible${visibles > 1 ? 's' : ''}` : 'qui veut se montrer enfonce son épingle'}
            {rs.some((r) => r.moi && r.actif) ? ' · tu es visible' : ''}</small></span>
          <span className="bd-fleche">›</span>
        </button>}
        {/* 👥 Traces associées, et en associer une de 📂 Mes traces (Seb, 25/11). */}
        <TracesAssociees x={x} traces={v.traces.filter((t) => t.sortie === x.id)} onVoir={voirTrace} onToast={onToast} />
        {photos.length > 0 && <button className="bd-bande-photos" onClick={onAlbum}>
          <span className="bd-section"><b>📸 {photos.length} photo{photos.length > 1 ? 's' : ''}</b><small>de {auteurs} {auteurs > 1 ? 'buddies' : 'buddy'}</small></span>
          <span className="bd-bande-images">{photos.slice(0, 4).map((p, i) => <span key={p.id} className="bd-bande-image"><PhotoImage p={p} />
            {i === 3 && photos.length > 4 && <b>+{photos.length - 3}</b>}</span>)}</span>
        </button>}
        {x.debut <= aujourdhui() && <div className="bd-plus">
          <BoutonDeposer x={x} onToast={onToast} texte="📷 Ajouter" className="primary" />
          <button onClick={onAlbum}>📸 Album</button>
          <button onClick={onCarnet}>📖 Carnet</button>
        </div>}
      </>}
    </div>
    <PhotosSurCarte map={map} photos={photos} />
    <PositionsSurCarte map={map} x={x} />
    <HebergementsSurCarte map={map} hebergements={hebergements} />
    <PointSurCarte map={map} p={point} />
  </>;
}

function longueur(l: [number, number][]) {
  let m = 0;
  for (let i = 1; i < l.length; i++) {
    const [a, b] = [l[i - 1], l[i]];
    const k = Math.PI / 180, x = (b[0] - a[0]) * k * Math.cos(((a[1] + b[1]) / 2) * k), y = (b[1] - a[1]) * k;
    m += Math.sqrt(x * x + y * y) * 6371e3;
  }
  return m;
}

// ------------------------------------------------------------------ panneau de partage (écran 22, spec §3.4)

/** « aujourd'hui », « sam. 24 janv. » ou « sam. 24 – dim. 25 janv. » (Seb, 5/12 : reconnaître ses sorties). */
export function joursSortie(x: { debut: string; fin: string }, auj: string): string {
  const fin = x.fin && x.fin > x.debut ? x.fin : x.debut;
  if (x.debut === auj && fin === auj) return 'aujourd’hui';
  const f = (d: string, mois = true) => new Date(`${d}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', ...(mois ? { month: 'short' } : {}) });
  if (fin === x.debut) return f(x.debut);
  return `${f(x.debut, x.debut.slice(0, 7) !== fin.slice(0, 7))} – ${f(fin)}`;
}

/**
 * Le même panneau partout. Une trace part dans une discussion (Seb, 5/12 : « ça vise bien le chat ») : celle d'un
 * groupe, d'une personne (discussion à deux, créée au besoin) ou d'une sortie, puis un petit mot, un seul bouton
 * Partager, puis « Ou ailleurs » (les autres applis du téléphone). Là où la même trace est déjà, la tuile le dit.
 * Un hébergement, lui, se propose seulement dans mes sorties à venir.
 */
export function PartagePanel({ nom, ligne, hebergement, onAilleurs, onFermer, onToast }: {
  nom: string; ligne: [number, number][]; onAilleurs: () => void; onFermer: () => void; onToast: (m: string) => void;
  /** Un hébergement trouvé (écran 23) : il se range dans les sorties choisies, où je pars. */
  hebergement?: Lodging;
}) {
  const e = useBuddies();
  const compte = useCompte();
  const [choix, setChoix] = useState<Set<string>>(new Set());
  const [tous, setTous] = useState(false);
  const [tousBuddies, setTousBuddies] = useState(false);
  const deja = hebergement ? new Set<string>() : dejaPartagee(nom, ligne, e);
  const [mot, setMot] = useState('');
  const auj = aujourdhui();
  const { sorties } = vueSorties(e);
  // À venir ou en cours d'abord, puis les plus récemment actives.
  const moi = e.moi ?? 'moi';
  const actives = [...sorties].filter((x) => !hebergement || (x.fin >= auj && x.participants.some((p) => p.id === moi || p.id === 'moi')))
    .sort((a, b) => Number(b.fin >= auj) - Number(a.fin >= auj) || b.modifie_le.localeCompare(a.modifie_le)).slice(0, 6);
  const groupes = hebergement ? [] : appliquer(e).filter((g) => g.nature === 'bande');
  // Une personne : ses buddies de mes groupes ; la trace va dans notre discussion à deux.
  const buddies = hebergement ? [] : contacts(e).map((c) => c.b);
  const duo = (b: Buddy) => appliquer(e).find((g) => g.nature === 'duo' && g.membres.some((m) => m.id === b.id));
  const basculer = (id: string) => setChoix((c) => { const n = new Set(c); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const partager = async () => {
    const ids = [...choix];
    if (hebergement) {
      void proposer(ids, hebergement);
      onToast(navigator.onLine ? `« ${nom} » proposé à tes buddies` : `« ${nom} » partira au retour du réseau 🕓`);
      onFermer();
      return;
    }
    try {
      const duos: string[] = [];
      for (const b of buddies) if (choix.has(b.id)) duos.push(await ouvrirDuo(b));
      partagerTrace(nom, ligne, mot.trim(), { sorties: ids.filter((id) => sorties.some((x) => x.id === id)),
        groupes: [...ids.filter((id) => groupes.some((g) => g.id === id)), ...duos] });
      void synchroniser().catch(() => undefined);
      const n = ids.length;
      onToast(navigator.onLine ? `« ${nom} » envoyée dans ${n > 1 ? `${n} discussions` : 'la discussion'}` : `« ${nom} » partira au retour du réseau 🕓`);
      onFermer();
    } catch (err) { onToast((err as Error).message); }
  };
  return <div className="bd-voile" onClick={onFermer}><div className="bd-feuille bd-partage" onClick={(ev) => ev.stopPropagation()}>
    {/* Croix ronde en haut à droite = la fermeture (Seb, 5/12, règle #652). */}
    <CroixFermer onClick={onFermer} />
    <div className="xp-head"><h3>Partager « {nom} »</h3><small className="bd-quand">{hebergement ? prixHebergement(hebergement)
      : `${(longueur(ligne) / 1000).toFixed(1)} km`}</small></div>
    {connecte(compte) ? <>
      {groupes.length > 0 && <><h3 className="bd-section">Dans la discussion d'un groupe</h3>
        <div className="bd-defile">{(tous ? groupes : groupes.slice(0, 5)).map((g) => <button key={g.id} className={`bd-tuile rond${choix.has(g.id) ? ' oui' : ''}`} disabled={deja.has(g.id)} onClick={() => basculer(g.id)}>
          <Visage b={{ id: g.id, nom: g.nom, photo: g.photo }} taille={56} /><small>{deja.has(g.id) ? 'déjà dedans' : g.nom}</small></button>)}
          {!tous && groupes.length > 5 && <button className="bd-tuile rond" onClick={() => setTous(true)}><span className="bd-ajout">⋯</span><small>Tous</small></button>}</div></>}
      {buddies.length > 0 && <><h3 className="bd-section">À une personne</h3>
        <div className="bd-defile">{(tousBuddies ? buddies : buddies.slice(0, 5)).map((b) => {
          const dedans = !!duo(b) && deja.has(duo(b)!.id);
          return <button key={b.id} className={`bd-tuile rond${choix.has(b.id) ? ' oui' : ''}`} disabled={dedans} onClick={() => basculer(b.id)}>
            <Visage b={b} taille={56} /><small>{dedans ? 'déjà dedans' : b.pseudo}</small></button>;
        })}
          {!tousBuddies && buddies.length > 5 && <button className="bd-tuile rond" onClick={() => setTousBuddies(true)}><span className="bd-ajout">⋯</span><small>Tous</small></button>}</div></>}
      {/* Sorties en liste (Seb, 5/12, maquette A) : nom, groupe et dates en clair, coche à droite. */}
      {actives.length > 0 && <><h3 className="bd-section">Dans une sortie</h3>
        {!hebergement && <small className="pt-sous">sur sa carte et dans sa discussion</small>}
        <div className="pt-sorties">{actives.map((x) => {
          const g = appliquer(e).find((y) => y.id === x.groupe && y.nature === 'bande');
          return <label key={x.id} className={`pa-ligne${deja.has(x.id) ? ' pt-deja' : ''}`}><Carre x={x} taille={56} />
            <span className="pa-nom"><b>{x.nom}</b><small>{deja.has(x.id) ? 'déjà dedans' : [g?.nom, joursSortie(x, auj)].filter(Boolean).join(' · ')}</small></span>
            <input type="checkbox" checked={choix.has(x.id)} disabled={deja.has(x.id)} onChange={() => basculer(x.id)} /></label>;
        })}</div></>}
      {!actives.length && !groupes.length && <p className="hint">{hebergement ? 'Crée une sortie (👥) pour y proposer un hébergement à tes buddies.'
        : 'Crée un groupe ou une sortie (👥) pour y partager tes traces.'}</p>}
      <input value={mot} maxLength={300} placeholder="Un petit mot (facultatif)…" onChange={(ev) => setMot(ev.target.value)} />
      <button className="primary bd-grand" disabled={!choix.size} onClick={() => void partager()}>Partager</button>
    </> : <p className="hint">Connecte-toi (👤) pour partager tes traces avec tes buddies.</p>}
    <h3 className="bd-section">Ou ailleurs</h3>
    <button className="bd-ligne petite" onClick={() => { onFermer(); onAilleurs(); }}><span className="bd-ajout">⋯</span>
      <span className="bd-texte"><b>{hebergement ? 'WhatsApp, mail, SMS…' : 'WhatsApp, mail, fichier GPX…'}</b><small>les autres applis du téléphone</small></span></button>
  </div></div>;
}
