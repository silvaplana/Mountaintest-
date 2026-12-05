/**
 * 📞 Appels de groupe (spec/buddies.md §5.7, écrans 10 et 24) : l'état de l'appel, sans écran.
 * Le son passe par LiveKit (sur le VPS) ; le serveur des comptes donne le jeton d'entrée et fait sonner les autres.
 * Même rôle côté Kotlin (Appel.kt).
 */
import { Capacitor, registerPlugin } from '@capacitor/core';
import { LogLevel, Room, RoomEvent, setLogExtension, Track, type Participant, type RemoteTrack } from 'livekit-client';
import { enDiagnostic, envoyerAuServeur, noter, noterDetail, verifierDiagnostic } from './journal';
import { api } from '../compte/auth';
import { envoyerMessage, synchroniser } from './store';
import { ecouterFlux } from './evenements';
import type { EcranMontre } from './ecranMontre';
import type { EditionMontree } from './editionMontree';

export type Dest = { groupe?: string; sortie?: string };
type Reponse = { id: string; groupe: string | null; sortie: string | null; en_ligne: string[]; url: string; jeton: string; nouveau?: boolean };
/** Ce que dit la sonnerie (message Firebase, ou appel en cours vu par la synchro). */
export type Sonnerie = { appel: string; de: string; nom: string; groupe?: string; sortie?: string };
export type Voix = { id: string; pseudo: string };

export type EtatAppel = {
  id: string; nom: string; dest: Dest;
  /** sonne : écran 10 ; appel : j'appelle, personne n'a encore répondu ; en_ligne : on se parle. */
  phase: 'sonne' | 'connexion' | 'appel' | 'en_ligne';
  de?: string; debut?: number; voix: Voix[]; parle: string[]; muet: boolean;
  /** « Julie a décroché » / « Luc a raccroché », affiché quelques secondes dans la barre. */
  annonce?: { texte: string; jusqua: number };
  /** 🗺 « Suis ma carte » : je montre ma carte aux autres. */
  jeMontre?: boolean;
  /** Celui dont je suis la carte (une seule personne montre à la fois). */
  suit?: Voix | null;
  /** 🗺 Carte montrée depuis la messagerie : salle muette (pas de voix), `carte` = le message « carte » du fil. */
  muette?: boolean; carte?: string;
  /** Ma carte s'allumera dès que quelqu'un décroche (touchée pendant « Appel pour… »). */
  carteDesQue?: boolean;
};

/** Les calques de la carte, les mêmes chez ceux qui suivent. */
export type Calques = {
  pente: boolean; ombres: boolean; drones: boolean; meteo: boolean;
  /** Carte Soleil allumée : sa mesure et son mois (null : éteinte) ; légende des pentes ; types de chemin (Seb, 5/12). */
  soleil?: { m: 'energie' | 'duree'; mois: number } | null; legPentes?: boolean; chemins?: boolean;
};

/**
 * Le menu de MA trace ouvert chez celui qui montre (Seb, 5/12 : « si on clique sur afficher le profil, il faut que ça
 * le fasse ») : chez ceux qui suivent, le même menu s'ouvre, en lecture seule, avec les mêmes cases cochées.
 */
export type MenuTrace = { pente: boolean; profil: boolean };

/** Ce qui passe entre les téléphones pour « Suis ma carte » (spec/buddies.md §7.10). */
export type MsgCarte = (
  | { carte: { c: [number, number]; z: number; b: number; p: number; fond: string; cq?: Calques } }
  | { traces: { id: number; nom: string; couleur: string; ligne: [number, number][] }[] }
  /** Le trait que je dessine, en direct ([] : fini). */
  | { trait: [number, number][] }
  /** La trace dont j'ai ouvert le profil (null : fermé). */
  | { profil: { id: number; nom: string; couleur: string; ligne: [number, number][]; menu?: MenuTrace | null } | null }
  /** L'écran d'activité ouvert, sa fiche, ses filtres et où il en est (ecranMontre.ts). */
  | { ecran: EcranMontre }
  /** Le panneau « Modifier » d'une trace, ouvert chez celui qui montre (editionMontree.ts ; null : fermé). */
  | { edition: EditionMontree | null }
  | { carteFin: true }
  /** Posés à l'envoi : `s`, l'époque de cette carte (une par « j'allume ») ; `n`, le numéro du message dans l'époque. */
) & { s?: number; n?: number };

/** Sans réponse au bout d'une minute, l'appel s'arrête seul. */
export const ATTENTE_MS = 60_000;

/**
 * 📓 Les alertes de LiveKit vont dans le journal (Seb, 28/11 : son téléphone se « reconnectait » en plein partage, sans
 * qu'on sache pourquoi) : la raison de la reconnexion y apparaît.
 */
setLogExtension((niveau, msg, ctx) => {
  if (niveau < LogLevel.warn) return;
  const c = ctx as { reason?: unknown; error?: unknown; event?: unknown } | undefined;
  noter('livekit', LogLevel[niveau], msg, ...[c?.reason, c?.error, c?.event].filter((x) => x !== undefined).map((x) => String(x).slice(0, 200)));
});

let etat: EtatAppel | null = null;
let salle: Room | null = null;
/**
 * La salle est connectée (Seb, 28/11 : « Montrer ma carte » sans appel, l'autre carte ne bougeait pas). La salle muette
 * passe « en ligne » avant la connexion : un envoi parti trop tôt restait accroché par LiveKit à une connexion abandonnée,
 * et tous les envois suivants échouaient 15 s plus tard. Rien ne part avant ; le rattrapage des 4 s reprend ensuite.
 */
let connectee = false;
/**
 * 🗺 « Montrer ma carte » hors appel par REST + SSE (Seb, 29/11) : pas de salle LiveKit. Celui qui montre envoie
 * chaque morceau par POST ; le serveur garde le dernier et le pousse à ceux qui suivent par le flux SSE ; ceux qui
 * suivent relisent tout (GET) en arrivant et à chaque reconnexion du flux. Serveur : deploy/comptes/cartes_montrees.py.
 */
let parServeur: { carte: string; moi: Voix; finFlux: () => void } | null = null;
/** Choix provisoire du Super User (Seb, 29/11) : par où passe la carte que je montre. Par défaut, le serveur. */
export type TransportCarte = 'sse' | 'livekit';
export function transportCarte(): TransportCarte {
  try { return localStorage.getItem('carte-transport') === 'livekit' ? 'livekit' : 'sse'; } catch { return 'sse'; }
}
export function choisirTransportCarte(t: TransportCarte) { try { localStorage.setItem('carte-transport', t); } catch { /* rien */ } }

/** Mes appels (Seb, 2/12) : par l'appli (LiveKit, par défaut) ou par le vrai téléphone (le numéro du buddy est tapé
 * dans le téléphone du smartphone). Choisi dans le profil, gardé sur ce téléphone. */
export type FaconAppel = 'appli' | 'telephone';
export function faconAppel(): FaconAppel {
  const imposee = appelsImposes();
  if (imposee !== 'chacun') return imposee;
  try { return localStorage.getItem('appels-par') === 'telephone' ? 'telephone' : 'appli'; } catch { return 'appli'; }
}
/** Appels imposés par le Super User pour les essais (Seb, 5/12, GET /reglages) : « chacun » laisse le choix du profil. */
export type AppelsImposes = 'chacun' | FaconAppel;
export function appelsImposes(): AppelsImposes {
  try { const v = localStorage.getItem('appels-imposes'); return v === 'appli' || v === 'telephone' ? v : 'chacun'; } catch { return 'chacun'; }
}
export function retenirAppelsImposes(v: unknown) {
  if (v !== 'chacun' && v !== 'appli' && v !== 'telephone') return;
  try { localStorage.setItem('appels-imposes', v); } catch { /* rien */ }
}
export function choisirFaconAppel(f: FaconAppel) { try { localStorage.setItem('appels-par', f); } catch { /* rien */ } }
/** Ouvre le téléphone du smartphone avec le numéro déjà tapé (Android et iPhone) ; on n'a plus qu'à appuyer. */
export function appelerAuTelephone(numero: string) {
  const n = numero.replace(/[^\d+]/g, '');
  // Android (Seb, 3/12) : l'appel part sans le composeur et l'appli revient devant. iPhone et web : le lien tel:.
  if (Capacitor.getPlatform() === 'android') { void appelerAndroid(n).catch(() => { window.location.href = `tel:${n}`; }); return; }
  window.location.href = `tel:${n}`;
}
/**
 * Pour rester devant pendant l'appel, Android demande « Afficher par-dessus les autres applis » (Seb, 3/12) : au
 * premier appel sans elle, on ouvre ce réglage au lieu d'appeler (une seule fois) ; ensuite on appelle de toute façon.
 */
async function appelerAndroid(n: string) {
  const deja = (() => { try { return localStorage.getItem('appel-par-dessus-demande') === '1'; } catch { return true; } })();
  if (!deja && !(await VraiAppel.peutRevenir()).oui) {
    // On prévient avant d'ouvrir les réglages (Seb, 3/12) : la fenêtre AvantAppel répond par repondreParDessus().
    demandeParDessus = n;
    abonnesParDessus.forEach((f) => f(n));
    return;
  }
  await VraiAppel.appeler({ numero: n });
}
/** « Par le téléphone » choisi dans Mes appels (Android) : la permission Téléphone tout de suite, pour que l'appli
 * revienne devant aussi après un appel reçu ; puis la fenêtre « Afficher par-dessus » si besoin. */
export async function preparerAppelsTelephone() {
  if (Capacitor.getPlatform() !== 'android') return;
  await VraiAppel.autoriserAppels().catch(() => undefined);
  if (!(await VraiAppel.peutRevenir()).oui) { demandeParDessus = ''; abonnesParDessus.forEach((f) => f('')); }
}
let demandeParDessus: string | null = null;
const abonnesParDessus = new Set<(n: string | null) => void>();
/** La fenêtre « Pour que l'appli reste devant… » : le numéro en attente, ou null. */
export function suivreDemandeParDessus(f: (n: string | null) => void) { abonnesParDessus.add(f); f(demandeParDessus); return () => { abonnesParDessus.delete(f); }; }
/** Ouvrir les réglages (l'appel attendra qu'on revienne et rappelle), ou appeler tout de suite sans. Demandé une fois. */
export function repondreParDessus(ouvrir: boolean) {
  const n = demandeParDessus;
  demandeParDessus = null;
  abonnesParDessus.forEach((f) => f(null));
  try { localStorage.setItem('appel-par-dessus-demande', '1'); } catch { /* rien */ }
  if (ouvrir && !n) { noter('vrai appel', 'réglage « afficher par-dessus » ouvert'); void VraiAppel.autoriserRetour(); return; }
  if (!n) return;
  if (ouvrir) { noter('vrai appel', 'réglage « afficher par-dessus » ouvert'); void VraiAppel.autoriserRetour(); }
  else void VraiAppel.appeler({ numero: n }).catch(() => { window.location.href = `tel:${n}`; });
}
const VraiAppel = registerPlugin<{
  appeler(o: { numero: string }): Promise<void>;
  peutRevenir(): Promise<{ oui: boolean }>;
  autoriserRetour(): Promise<void>;
  autoriserAppels(): Promise<void>;
  addListener(e: 'essai', f: (x: { texte: string }) => void): Promise<unknown>;
}>('VraiAppel');
// Chaque essai pour remettre l'appli devant après un appel par le téléphone, dans le journal (Envoyer le journal).
if (Capacitor.getPlatform() === 'android') void VraiAppel.addListener('essai', (x) => noter('vrai appel', x.texte)).catch(() => undefined);
/** Je suis dans une salle (LiveKit) ou sur une carte par le serveur. */
const branche = () => !!salle || !!parServeur;
/** La carte passe par le serveur (REST + SSE) : les messages peuvent être plus gros que dans une salle LiveKit. */
export const carteParServeur = () => !!parServeur;
/** Qui je suis dans la salle, ou sur la carte par le serveur. */
const moi = (): Voix => parServeur?.moi ?? { id: String(salle?.localParticipant.identity ?? ''), pseudo: salle?.localParticipant.name || 'Moi' };
let minuteur: ReturnType<typeof setTimeout> | undefined;
const abonnes = new Set<(e: EtatAppel | null) => void>();
/** 📍 Le repère d'un buddy (`pos` null : enlevé ; `id` '*' : tous enlevés, fin de l'appel). */
export type Doigt = { id: string; qui: string; pos: [number, number] | null; moi?: boolean };
const doigts = new Set<(d: Doigt) => void>();
/** 📓 Nature d'un message reçu ou envoyé, pour le journal. */
const natureDe = (m: object) => Object.keys(m).filter((k) => k !== 's' && k !== 'n' && k !== 'dn')[0] ?? '?';
const cartes = new Set<(m: MsgCarte, de: Voix) => void>();
const arrivees = new Set<() => void>();
const sons: HTMLMediaElement[] = [];
/** J'ai lancé l'appel : j'entends la tonalité tant que personne n'a décroché. */
let jAppelle = false;
/** 🗺 Lancé depuis la messagerie : je montre ma carte dès que quelqu'un décroche. */
let montrerDesQue = false;
let audio: AudioContext | null = null;
let tonalite: ReturnType<typeof setInterval> | undefined;

/** Un bip : fréquences jouées l'une après l'autre (durée de chacune en secondes). */
function bip(freqs: number[], d: number, volume = 0.25) {
  if (!audio) return;
  const t0 = audio.currentTime;
  freqs.forEach((f, i) => {
    const o = audio!.createOscillator(), g = audio!.createGain();
    o.frequency.value = f;
    g.gain.setValueAtTime(volume, t0 + i * d);
    g.gain.setValueAtTime(0, t0 + (i + 1) * d);
    o.connect(g).connect(audio!.destination);
    o.start(t0 + i * d); o.stop(t0 + (i + 1) * d);
  });
}
/** Tonalité de retour d'appel à la française : 440 Hz, 1,5 s toutes les 5 s. */
export function tonaliteDoitSonner(jappelle: boolean, e: EtatAppel | null) {
  return jappelle && !!e && !e.muette && (e.phase === 'connexion' || e.phase === 'appel') && !e.voix.length;
}
function tonaliteSelon(e: EtatAppel | null) {
  // Dès que quelqu'un est là, plus de tonalité (Seb, 27/11 : elle continuait parfois après le décroché).
  const faut = tonaliteDoitSonner(jAppelle, e);
  if (faut && !tonalite) { bip([440], 1.5, 0.15); tonalite = setInterval(() => bip([440], 1.5, 0.15), 5000); }
  if (!faut && tonalite) { clearInterval(tonalite); tonalite = undefined; }
}

export const appelEnCours = () => etat;
export function suivreAppel(f: (e: EtatAppel | null) => void) { abonnes.add(f); return () => { abonnes.delete(f); }; }
/** 📍 Montrer du doigt : les repères posés, déplacés ou enlevés (les miens et ceux des autres). */
export function suivreDoigts(f: (d: Doigt) => void) { doigts.add(f); return () => { doigts.delete(f); }; }
/** 🗺 Les messages « Suis ma carte » reçus, et l'arrivée d'un buddy (pour lui renvoyer ma carte). */
export function suivreCartes(f: (m: MsgCarte, de: Voix) => void, arrive: () => void) {
  cartes.add(f); arrivees.add(arrive);
  return () => { cartes.delete(f); arrivees.delete(arrive); };
}
function changer(e: EtatAppel | null) {
  const avant = etat;
  etat = e;
  // 🗺 En appel, j'allume ou j'éteins ma carte : ceux qui sont en ligne reçoivent une notification (Seb, 27/11).
  if (avant && !avant.muette && avant.phase === 'en_ligne' && !!avant.jeMontre !== !!(e && e.id === avant.id && e.jeMontre)) {
    void api('POST', `/appels/${avant.id}/carte`, { on: !avant.jeMontre }).catch(() => undefined);
  } else if (e && !e.muette && e.phase === 'en_ligne' && e.jeMontre && (!avant || avant.id !== e.id || avant.phase !== 'en_ligne')) {
    void api('POST', `/appels/${e.id}/carte`, { on: true }).catch(() => undefined);
  }
  tonaliteSelon(e); garder(e); abonnes.forEach((f) => f(e));
}

/** « 3:12 » */
export function duree(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
/** « Julie parle… · Luc » : qui parle d'abord, puis les autres en ligne. */
export function enLigne(e: EtatAppel): string {
  const parle = e.voix.filter((v) => e.parle.includes(v.id));
  const autres = e.voix.filter((v) => !e.parle.includes(v.id));
  return [parle.length ? `${parle.map((v) => v.pseudo).join(', ')} parle${parle.length > 1 ? 'nt' : ''}…` : '', autres.map((v) => v.pseudo).join(', ')]
    .filter(Boolean).join(' · ') || 'personne encore';
}

/** 📞 J'appelle un groupe ou une sortie (ou je rejoins l'appel déjà en cours). */
export async function appeler(dest: Dest, nom: string) {
  if (etat?.muette) await raccrocher(); // la carte montrée en s'écrivant s'arrête : on passe à l'appel
  if (etat) return;
  // Créé pendant le toucher sur 📞 : sinon Android refuse de jouer le son.
  try { audio ??= new AudioContext(); void audio.resume(); } catch { audio = null; }
  jAppelle = true;
  changer({ id: '', nom, dest, phase: 'connexion', voix: [], parle: [], muet: false });
  try {
    const r = await api<Reponse>('POST', '/appels', dest);
    if (appelEnCours()?.phase === 'connexion') await entrer(r, nom); // sinon : raccroché pendant la connexion
  } catch (e) { jAppelle = false; changer(null); throw e; }
}

/** L'écran 10 : un buddy m'appelle. */
export function sonner(s: Sonnerie) {
  if (etat?.muette) void raccrocher(); // une carte suivie en s'écrivant cède la place à l'appel
  if (etat) return; // déjà en appel : on ne coupe pas
  changer({ id: s.appel, nom: s.nom, dest: { groupe: s.groupe || undefined, sortie: s.sortie || undefined }, phase: 'sonne', de: s.de,
    voix: [], parle: [], muet: false });
  clearTimeout(minuteur);
  minuteur = setTimeout(() => { if (etat?.phase === 'sonne') changer(null); }, 45_000);
}
/** L'appelant a raccroché avant ma réponse. */
export function finSonnerie(appel: string) { if (etat?.phase === 'sonne' && etat.id === appel) changer(null); }
export const refuser = () => { if (etat?.phase === 'sonne') changer(null); };

export async function decrocher() {
  const e = etat;
  if (!e || e.phase !== 'sonne') return;
  jAppelle = false; // je réponds : pas de tonalité chez moi
  changer({ ...e, phase: 'connexion' });
  try {
    const r = await api<Reponse>('POST', `/appels/${e.id}/rejoindre`);
    if (appelEnCours()?.phase === 'connexion') await entrer(r, e.nom);
  } catch (err) { changer(null); throw err; }
}

async function entrer(r: Reponse, nom: string, muette?: { carte: string; montre: boolean }) {
  // Deux connexions (envoi, réception), le mode que comprend notre serveur LiveKit v1.8 (journal de Seb, 28/11 :
  // « v1 RTC path not found », la connexion unique échouait puis LiveKit se rabattait).
  const room = new Room({ adaptiveStream: false, dynacast: false, singlePeerConnection: false });
  salle = room;
  connectee = false;
  const voix = () => [...room.remoteParticipants.values()].map((p) => ({ id: p.identity, pseudo: p.name || '?' }));
  let pret = false; // celui qui rejoint ne se fait pas annoncer ceux déjà là
  const annonces = new Set<string>(); // ceux dont l'arrivée a déjà été annoncée dans cet appel
  const maj = () => {
    if (!etat || salle !== room) return;
    const v = voix();
    const ensemble = v.length > 0;
    // Quelqu'un décroche ou raccroche : un son, une vibration et son nom dans la barre.
    const avant = new Set(etat.voix.map((x) => x.id)), apres = new Set(v.map((x) => x.id));
    const arrives = v.filter((x) => !avant.has(x.id)), partis = etat.voix.filter((x) => !apres.has(x.id));
    let annonce = etat.annonce;
    if (arrives.length) { arrivees.forEach((f) => f()); if (monDoigt) envoyerDoigt(true); } // il voit mon repère
    // Un buddy dont la connexion saute (PC, réseau faible) repart et revient sans cesse : « tou-dou, tou-dou… » en boucle
    // (Seb, 27/11). On n'annonce une arrivée qu'une fois, et un départ seulement s'il dure 5 s.
    const nouveaux = arrives.filter((x) => !annonces.has(x.id));
    arrives.forEach((x) => annonces.add(x.id));
    if (muette || (!pret && !jAppelle)) { /* rien à annoncer */ } else if (nouveaux.length) {
      bip([660, 880], 0.15); navigator.vibrate?.(200);
      annonce = { texte: `${nouveaux.map((x) => x.pseudo).join(' et ')} ${nouveaux.length > 1 ? 'ont' : 'a'} décroché`, jusqua: Date.now() + 4000 };
    } else if (partis.length) {
      setTimeout(() => {
        const vraiment = partis.filter((x) => !voix().some((y) => y.id === x.id) && annonces.has(x.id));
        if (!vraiment.length || !etat || salle !== room) return;
        vraiment.forEach((x) => annonces.delete(x.id));
        bip([660, 440], 0.15);
        changer({ ...etat, annonce: { texte: `${vraiment.map((x) => x.pseudo).join(' et ')} ${vraiment.length > 1 ? 'ont' : 'a'} raccroché`, jusqua: Date.now() + 4000 } });
      }, 5000);
    }
    const montre = etat.jeMontre || (montrerDesQue && ensemble);
    if (montre) montrerDesQue = false;
    const suit = etat.suit && apres.has(etat.suit.id) ? etat.suit : null;
    // Carte suivie depuis la messagerie : celui qui montrait est parti. On ne quitte plus tout de suite (Seb, 28/11) :
    // son téléphone peut rentrer dans la salle après une connexion cassée ; on attend 30 s (ci-dessous).
    // J'attendais sa carte (silence) et il n'y a plus personne : on quitte si personne ne revient dans les 30 s.
    if (muette && !etat.jeMontre && pret && !ensemble) {
      clearTimeout(minuteur);
      minuteur = setTimeout(() => { if (salle === room && etat?.muette && !etat.suit && !room.remoteParticipants.size) void raccrocher(); }, 30_000);
    }
    changer({ ...etat, voix: v, annonce, jeMontre: montre, suit, phase: ensemble || muette ? 'en_ligne' : etat.phase === 'en_ligne' ? 'en_ligne' : 'appel',
      debut: etat.debut ?? (ensemble ? Date.now() : undefined) });
  };
  room.on(RoomEvent.ParticipantConnected, maj)
    // Parti : son repère s'en va avec lui.
    .on(RoomEvent.ParticipantDisconnected, (p?: Participant) => { if (p) { doigtsRecus.delete(p.identity); doigts.forEach((f) => f({ id: p.identity, qui: '', pos: null })); } maj(); })
    .on(RoomEvent.ActiveSpeakersChanged, (ps: Participant[]) => { if (etat && salle === room) changer({ ...etat, parle: ps.map((p) => p.identity) }); })
    .on(RoomEvent.TrackSubscribed, (t: RemoteTrack) => { if (t.kind === Track.Kind.Audio) { const el = t.attach(); el.style.display = 'none'; document.body.appendChild(el); sons.push(el); } })
    .on(RoomEvent.TrackUnsubscribed, (t: RemoteTrack) => { t.detach().forEach((el) => el.remove()); })
    .on(RoomEvent.DataReceived, (data: Uint8Array, p?: Participant) => {
      try {
        const m = JSON.parse(new TextDecoder().decode(data)) as { doigt?: [number, number] | null; dn?: number } & Partial<Record<'carte' | 'traces' | 'carteFin' | 'trait' | 'profil' | 'ecran' | 'edition', unknown>>;
        const k = natureDe(m);
        if (k !== 'carte' || ((m as { n?: number }).n ?? 0) % 4 === 0) noterDetail('←', k, `${data.length}o`, p?.name, `n${(m as { n?: number }).n ?? ''}`);
        if (p && 'doigt' in m) recevoirDoigt(m.doigt ?? null, m.dn ?? 0, { id: p.identity, pseudo: p.name || '?' });
        if (p && (m.carte || m.traces || m.carteFin || m.trait || 'profil' in m || m.ecran || 'edition' in m)) recevoirCarte(m as MsgCarte, { id: p.identity, pseudo: p.name || '?' });
      } catch { /* message inconnu : ignoré */ }
    })
    .on(RoomEvent.Disconnected, (r?: unknown) => { noter('salle déconnectée', String(r ?? '')); if (salle === room) fini(); })
    .on(RoomEvent.Reconnecting, () => noter('⚠ reconnexion…'))
    .on(RoomEvent.Reconnected, () => { noter('reconnecté'); arrivees.forEach((f) => f()); }) // tout repart aussitôt
    .on(RoomEvent.ConnectionQualityChanged, (q: unknown, p?: Participant) => noterDetail('qualité', String(q), p?.name));
  noter(muette ? (muette.montre ? 'salle carte : je montre' : 'salle carte : je suis') : 'salle appel', r.id);
  surveiller(room);
  if (muette) {
    changer({ id: r.id, nom, dest: { groupe: r.groupe ?? undefined, sortie: r.sortie ?? undefined }, phase: 'en_ligne', voix: [], parle: [], muet: true,
      muette: true, carte: muette.carte, jeMontre: muette.montre });
    await room.connect(r.url, r.jeton);
    if (salle !== room) { void room.disconnect().catch(() => undefined); return; }
    connectee = true;
    maj();
    pret = true;
    if (muette.montre) arrivees.forEach((f) => f()); // ma carte part dès que la salle est prête
    // Je suis une carte et personne ne la montre (plus) : on quitte au bout de 8 s.
    if (!muette.montre) {
      clearTimeout(minuteur);
      minuteur = setTimeout(() => { if (etat?.muette && !etat.suit && salle === room) { void raccrocher(); carteAbsente.forEach((f) => f()); } }, 8000);
    }
    return;
  }
  changer({ id: r.id, nom, dest: { groupe: r.groupe ?? undefined, sortie: r.sortie ?? undefined }, phase: 'appel', voix: [], parle: [], muet: false });
  await room.connect(r.url, r.jeton);
  // Raccroché pendant la connexion (« Appel pour… », Seb 27/11) : surtout ne pas allumer le micro après coup.
  if (salle !== room) { void room.disconnect().catch(() => undefined); return; }
  connectee = true;
  await room.localParticipant.setMicrophoneEnabled(true);
  if (salle !== room) { void room.disconnect().catch(() => undefined); return; }
  void room.startAudio().catch(() => undefined);
  void api('POST', `/appels/${r.id}/presence`, { en_ligne: true }).catch(() => undefined);
  maj();
  pret = true;
  // J'appelle et personne ne répond : on raccroche seul au bout d'une minute.
  clearTimeout(minuteur);
  minuteur = setTimeout(() => { if (etat?.phase === 'appel' && salle === room) void raccrocher(); }, ATTENTE_MS);
}

/**
 * 📓 Mode diagnostic seulement, toutes les 15 s tant qu'on est dans une salle : par où passe le son (UDP direct, ou TCP / relais quand les ports
 * UDP sont fermés : ça rame), l'aller-retour, pour la voix reçue les paquets perdus, la gigue et la part masquée, et les paquets de voix envoyés.
 */
function surveiller(room: Room) {
  const pcs = () => {
    const m = (room as unknown as { engine?: { pcManager?: Record<'publisher' | 'subscriber', { _pc?: RTCPeerConnection } | undefined> } }).engine?.pcManager;
    return [m?.subscriber?._pc, m?.publisher?._pc].filter((x): x is RTCPeerConnection => !!x);
  };
  void verifierDiagnostic().catch(() => undefined);
  let tour = 0;
  const t = setInterval(() => {
    if (salle !== room) { clearInterval(t); return; }
    // Chaque minute : le mode diagnostic a-t-il été allumé (ou éteint) ? Toutes les 2 min : le journal part.
    if (++tour % 4 === 0) void verifierDiagnostic().catch(() => undefined);
    if (tour % 8 === 0) void envoyerAuServeur('en cours de salle').catch(() => undefined);
    if (!enDiagnostic()) return;
    for (const pc of pcs()) void pc.getStats().then((r) => {
      const par = new Map<string, Record<string, unknown>>();
      r.forEach((v: Record<string, unknown>) => par.set(v.id as string, v));
      let paire: Record<string, unknown> | undefined;
      const voix: string[] = [];
      par.forEach((v) => {
        if (v.type === 'transport' && v.selectedCandidatePairId) paire = par.get(v.selectedCandidatePairId as string);
        // masquée : part de la voix reçue inventée par le téléphone faute de paquets à temps (voix hachée ou robotique).
        if (v.type === 'inbound-rtp' && v.kind === 'audio') voix.push(`voix reçue perdus=${v.packetsLost} gigue=${Math.round(Number(v.jitter ?? 0) * 1000)}ms`
          + ` masquée=${Math.round(100 * Number(v.concealedSamples ?? 0) / Math.max(1, Number(v.totalSamplesReceived ?? 0)))}%`);
        if (v.type === 'outbound-rtp' && v.kind === 'audio') voix.push(`voix envoyée paquets=${v.packetsSent}`);
      });
      const l = paire && par.get(paire.localCandidateId as string), d = paire && par.get(paire.remoteCandidateId as string);
      noter('réseau', l ? `${l.candidateType}/${l.protocol}→${d?.candidateType}/${d?.port}` : 'pas de route',
        paire ? `rtt=${Math.round(Number(paire.currentRoundTripTime ?? 0) * 1000)}ms` : '', ...voix);
    }).catch(() => undefined);
  }, 15_000);
}

function fini() {
  noter('fin de la salle');
  void envoyerAuServeur(etat?.muette ? 'fin de carte partagée' : 'fin d\'appel').catch(() => undefined);
  // 🗺 Je partageais ma carte en s'écrivant : « Seb a arrêté de partager sa carte » part dans le fil (Seb, 27/11).
  if (etat?.muette && etat.jeMontre && etat.carte) {
    envoyerMessage(etat.dest, { nature: 'carte_fin', texte: etat.carte });
    void synchroniser().catch(() => undefined);
  }
  const id = etat?.muette ? undefined : etat?.id;
  clearTimeout(minuteur);
  sons.splice(0).forEach((el) => el.remove());
  salle = null;
  connectee = false;
  if (parServeur) {
    const { carte, finFlux } = parServeur;
    parServeur = null; finFlux();
    void api('POST', `/cartes/${carte}/quitter`).catch(() => undefined);
  }
  jAppelle = false;
  montrerDesQue = false;
  ignore = null;
  enAttente.clear(); enRoute.clear();
  epoque = epoqueVue = numero = suitEpoque = 0; finies.clear(); recus.clear();
  monDoigt = null; doigtsRecus.clear(); doigts.forEach((f) => f({ id: '*', qui: '', pos: null }));
  changer(null);
  if (id) void api('POST', `/appels/${id}/presence`, { en_ligne: false }).catch(() => undefined);
}

export async function raccrocher() {
  const room = salle;
  if (!room && parServeur) { fini(); return; } // carte par le serveur : pas de salle à quitter
  if (!room) { jAppelle = false; changer(null); return; } // raccroché avant la salle : la prochaine sonnerie reçue n'aura pas la tonalité
  fini(); // salle oubliée d'abord : la déconnexion qui suit ne refait pas fini()
  await room.disconnect().catch(() => undefined);
}

export async function couperMicro(muet: boolean) {
  if (!salle || !etat) return;
  await salle.localParticipant.setMicrophoneEnabled(!muet);
  changer({ ...etat, muet });
}

/**
 * 🗺 Depuis la messagerie : en appel, j'allume ma carte ; sinon j'appelle la bande et ma carte s'allume dès que
 * quelqu'un décroche (« Suis ma carte » passe par l'appel).
 */
/** 🗺 Pendant « Appel pour… » (Seb, 27/11) : ma carte s'allumera chez eux dès qu'ils décrochent ; un 2e appui annule. */
export function montrerMaCarteDesQue() {
  if (!etat || etat.phase === 'en_ligne' || etat.muette) return;
  montrerDesQue = !montrerDesQue;
  changer({ ...etat, carteDesQue: montrerDesQue });
}

export async function montrerMaCarteA(dest: Dest, nom: string) {
  if (etat) { if (etat.phase === 'en_ligne') montrerMaCarte(true); else { montrerDesQue = true; changer({ ...etat, carteDesQue: true }); } return; }
  await appeler(dest, nom);
  const e = etat as EtatAppel | null; if (e) { montrerDesQue = true; changer({ ...e, carteDesQue: true }); }
}

/**
 * 🗺 Depuis la messagerie, sans appel (Seb, 27/11) : un message « carte » part dans le fil, j'entre dans sa salle muette
 * et je montre ma carte ; ceux qui touchent « Suivre » sur le message entrent dans la même salle.
 */
export async function proposerMaCarte(dest: Dest, nom: string, creer: () => Promise<string>) {
  noter('je partage ma carte avec', nom, etat ? '(déjà dans une salle)' : '');
  if (etat) return;
  const carte = await creer();
  const r = await api<ReponseCarte>('POST', `/cartes/${carte}`);
  if (etat) return;
  if (r.mode === 'sse') { await entrerParServeur(r, dest, nom, { carte, montre: true }); return; }
  await entrer({ id: r.id, groupe: dest.groupe ?? null, sortie: dest.sortie ?? null, en_ligne: [], url: r.url ?? '', jeton: r.jeton ?? '' }, nom, { carte, montre: true });
}
type ReponseCarte = { id: string; mode?: TransportCarte; url?: string; jeton?: string; moi?: Voix };
type EtatCarte = { messages: MsgCarte[]; par: Voix | null; doigts: { de: Voix; doigt: [number, number] | null; dn: number }[] };

/** 🗺 Montrer ou suivre une carte par le serveur (REST + SSE), sans salle LiveKit. */
async function entrerParServeur(r: ReponseCarte, dest: Dest, nom: string, c: { carte: string; montre: boolean }) {
  const carte = c.carte;
  noter(c.montre ? 'carte par le serveur : je montre' : 'carte par le serveur : je suis', carte);
  const relire = async () => {
    if (parServeur?.carte !== carte || etat?.jeMontre) return;
    try {
      const e = await api<EtatCarte>('GET', `/cartes/${carte}/etat`);
      if (parServeur?.carte !== carte) return;
      noterDetail('état relu', e.messages.length, e.par?.pseudo);
      if (e.par) for (const m of e.messages) recevoirCarte(m, e.par);
      for (const d of e.doigts) if (d.de.id !== moi().id) recevoirDoigt(d.doigt, d.dn, d.de);
    } catch (err) { noter('impossible de relire la carte', (err as Error)?.message); }
  };
  const finFlux = ecouterFlux({
    ouvert: () => { noterDetail('flux rouvert : je relis la carte'); void relire(); },
    evenement: (ev) => {
      if (ev.carte !== carte || !parServeur) return;
      const de = ev.de as Voix;
      if (de?.id === moi().id) return;
      if (ev.type === 'carte') { noterDetail('←', natureDe(ev.m as object), de.pseudo, `n${(ev.m as { n?: number }).n ?? ''}`); recevoirCarte(ev.m as MsgCarte, de); }
      else if (ev.type === 'doigt') recevoirDoigt((ev.doigt as [number, number] | null) ?? null, Number(ev.dn) || 0, de);
    },
  });
  parServeur = { carte, moi: r.moi ?? { id: '', pseudo: 'Moi' }, finFlux };
  connectee = true;
  changer({ id: r.id, nom, dest, phase: 'en_ligne', voix: [], parle: [], muet: true, muette: true, carte, jeMontre: c.montre });
  if (c.montre) { arrivees.forEach((f) => f()); return; } // tout mon état part tout de suite
  await relire();
  // Personne ne montre (plus) cette carte : on arrête d'attendre au bout de 30 s.
  clearTimeout(minuteur);
  minuteur = setTimeout(() => { if (parServeur?.carte === carte && !etat?.suit) { void raccrocher(); carteAbsente.forEach((f) => f()); } }, 30_000);
}
/** 🗺 « Suivre » sur un message « carte » du fil. */
export async function suivreUneCarte(carte: string, dest: Dest, nom: string) {
  noter('Suivre la carte de', nom, carte, etat ? `(salle ${etat.muette ? 'carte' : 'appel'} déjà ouverte)` : '');
  if (etat?.carte === carte) return;
  if (etat && !etat.muette) throw new Error('Tu es déjà en appel');
  if (etat) await raccrocher();
  const r = await api<ReponseCarte>('POST', `/cartes/${carte}`);
  if (r.mode === 'sse') { await entrerParServeur(r, dest, nom, { carte, montre: false }); return; }
  await entrer({ id: r.id, groupe: dest.groupe ?? null, sortie: dest.sortie ?? null, en_ligne: [], url: r.url ?? '', jeton: r.jeton ?? '' }, nom, { carte, montre: false });
}
const carteAbsente = new Set<() => void>();
/** Prévenu quand on a touché Suivre mais que personne ne montre plus cette carte. */
export function siCarteAbsente(f: () => void) { carteAbsente.add(f); return () => { carteAbsente.delete(f); }; }

/** 🗺 J'allume ou j'éteins « Suis ma carte ». */
export function montrerMaCarte(on: boolean) {
  noter(on ? 'je montre ma carte' : 'je ne montre plus ma carte', etat?.phase);
  if (!branche() || etat?.phase !== 'en_ligne') return;
  if (etat.muette && !on) { envoyerCarte({ carteFin: true }); void raccrocher(); return; }
  changer({ ...etat, jeMontre: on, suit: on ? null : etat.suit });
  if (!on) envoyerCarte({ carteFin: true });
}
/**
 * File d'envoi de « Suis ma carte » (Seb, 27/11 : le suivi se figeait au bout de quelques secondes). Producteur-
 * consommateur, mais sans file qui grossit : par nature de message (vue, traces, trait, profil), on ne garde que le
 * DERNIER état, et un seul envoi est en route à la fois. Si le réseau ralentit, les états intermédiaires sautent
 * (le trait de l'instant t remplace celui de t-1) au lieu de s'empiler. La vue part en « rapide » (perte acceptée,
 * jamais de bouchon) ; le reste en « sûr ». Un envoi sûr bloqué plus de 6 s repart en rapide.
 */
const enAttente = new Map<string, MsgCarte>();
const enRoute = new Map<string, number>();
/**
 * Ordre des messages de carte. Le canal « rapide » ne garde pas l'ordre, et il est distinct du canal « sûr » : une
 * vue pouvait arriver après la fin de la carte (le buddy se remettait à suivre quelqu'un qui ne montre plus rien,
 * pour toujours), ou une vieille vue après une neuve. Chaque « j'allume » ouvre une époque `s`, plus grande que
 * toutes celles vues dans l'appel (horloge de Lamport : l'heure du téléphone ne sert que de point de départ) ;
 * chaque message y porte un numéro `n`. Celui qui reçoit jette ce qui est d'une époque finie ou d'un numéro dépassé.
 * Deux buddies qui allument en même temps : la plus grande époque garde la main, l'autre s'éteint (avant, chacun
 * s'éteignait en recevant l'autre, et plus personne ne montrait). Un message sans `s` (ancienne version) passe comme avant.
 */
let epoque = 0, epoqueVue = 0, numero = 0, suitEpoque = 0;
/**
 * Chien de garde (Seb, 27/11) : celui qui montre renvoie tout son état toutes les 4 s. Sans un message de lui pendant
 * 15 s, sa carte est tenue pour finie, comme s'il l'avait éteinte : la fin a pu se perdre (reconnexion), ou son appli
 * dort. S'il montre toujours, son prochain message fait resuivre tout seul.
 */
export const SILENCE_CARTE_MS = 15_000;
let dernierMessageCarte = 0;
let chien: ReturnType<typeof setInterval> | undefined;
function garder(e: EtatAppel | null) {
  if (e?.suit && !chien) {
    dernierMessageCarte = Date.now();
    chien = setInterval(() => {
      if (!etat?.suit || Date.now() - dernierMessageCarte <= SILENCE_CARTE_MS) return;
      // Hors appel (Seb, 28/11) : on ne quitte plus la salle, on attend sa carte ; son prochain message fait resuivre.
      if (etat.muette) {
        noter('silence 15 s : j’attends sa carte', etat.suit.pseudo); changer({ ...etat, suit: null });
        // Par le serveur, rien ne dit qu'il est parti : sans nouvelles de lui pendant 60 s de plus, on arrête d'attendre.
        if (parServeur) { const c = parServeur.carte; clearTimeout(minuteur); minuteur = setTimeout(() => { if (parServeur?.carte === c && !etat?.suit) void raccrocher(); }, 60_000); }
      }
      else recevoirCarte({ carteFin: true }, etat.suit);
    }, 3000);
  } else if (!e?.suit && chien) { clearInterval(chien); chien = undefined; }
}
const finies = new Map<string, number>();
const recus = new Map<string, { s: number; n: number }>();
// La nature d'un morceau : sa clé autre que s et n, où qu'elle soit (le serveur les rend avec s et n en tête).
const natureCarte = (m: MsgCarte) => natureDe(m);
function publier(m: MsgCarte, reliable: boolean) {
  if (parServeur) {
    // Par le serveur : un POST par morceau ; la file (pousser) n'en laisse qu'un en route par nature.
    const corps = JSON.stringify(m), t = Date.now(), k = natureDe(m), carte = parServeur.carte;
    const bavard = k === 'carte' && (m.n ?? 0) % 4 !== 0;
    return api('POST', `/cartes/${carte}/etat`, m)
      .then(() => { if (!bavard) noterDetail('→', k, 'serveur', `${corps.length}o`, `n${m.n ?? ''}`, `${Date.now() - t}ms`); })
      .catch((err: Error) => noter('→ ÉCHEC', k, 'serveur', `${corps.length}o`, err?.message));
  }
  if (!salle || !connectee) return Promise.resolve();
  const d = new TextEncoder().encode(JSON.stringify(m)), t = Date.now(), k = natureDe(m);
  // 📓 La vue part 4 fois par seconde : une ligne sur 4 suffit.
  const bavard = k === 'carte' && (m.n ?? 0) % 4 !== 0;
  return salle.localParticipant.publishData(d, { reliable })
    .then(() => { if (!bavard) noterDetail('→', k, reliable ? 'sûr' : 'rapide', `${d.length}o`, `n${m.n ?? ''}`, `${Date.now() - t}ms`); })
    .then(() => { echecs = 0; })
    .catch((err: Error) => {
      noter('→ ÉCHEC', k, `${d.length}o`, err?.message);
      // Journal de Seb (28/11) : après une négociation ratée puis une reconnexion, plus aucun envoi ne passe
      // (« PC manager is closed »). Une salle neuve marche toujours : je montre ma carte, j'y rentre de nouveau.
      if (etat?.muette && etat.jeMontre && ++echecs >= 3) void rentrer();
    });
}
let echecs = 0, rentrant = false;
/** 🗺 Je montre ma carte hors appel et ma connexion est cassée : je quitte la salle et j'y rentre, sans rien arrêter. */
async function rentrer() {
  const e = etat;
  if (rentrant || !e?.muette || !e.jeMontre || !e.carte) return;
  rentrant = true; echecs = 0;
  noter('je rentre dans la salle de ma carte');
  const vieille = salle;
  salle = null; connectee = false; // sa déconnexion ne termine pas la carte (fini seulement si c'est la salle en cours)
  enAttente.clear(); enRoute.clear();
  void vieille?.disconnect().catch(() => undefined);
  try {
    const r = await api<{ id: string; url: string; jeton: string }>('POST', `/cartes/${e.carte}`);
    if (etat === e || (etat?.muette && etat.carte === e.carte && etat.jeMontre)) {
      await entrer({ id: r.id, groupe: e.dest.groupe ?? null, sortie: e.dest.sortie ?? null, en_ligne: [], url: r.url, jeton: r.jeton }, e.nom, { carte: e.carte, montre: true });
    }
  } catch (err) { noter('impossible de rentrer dans la salle', (err as Error)?.message); }
  finally { rentrant = false; }
}
function pousser(k: string) {
  const m = enAttente.get(k);
  if (!m || enRoute.has(k) || !branche()) return;
  enAttente.delete(k);
  const debut = Date.now();
  enRoute.set(k, debut);
  const bouchon = parServeur ? undefined : setTimeout(() => { noter('⚠ bloqué 6 s, repart en rapide', k); void publier(m, false); }, 6000);
  void publier(m, true).finally(() => {
    clearTimeout(bouchon);
    if (enRoute.get(k) === debut) enRoute.delete(k);
    pousser(k);
  });
}
export function envoyerCarte(m: MsgCarte) {
  if (!branche() || etat?.phase !== 'en_ligne') return;
  const k = natureCarte(m);
  // Ma carte est éteinte : un mouvement de carte encore en route (l'écran se met à jour un instant après) ne part plus.
  if (k !== 'carteFin' && !etat.jeMontre) return;
  if (k !== 'carteFin' && !epoque) epoque = Math.max(Date.now(), epoqueVue + 1);
  m = { ...m, s: epoque, n: ++numero };
  if (k === 'carte' && !parServeur) { void publier(m, false); return; } // par le serveur, la vue passe aussi par la file
  if (k === 'carteFin') { enAttente.clear(); epoque = 0; } // rien de vieux ne doit arriver après la fin
  enAttente.set(k, m);
  pousser(k);
}
/** Pour les tests : vider la file. */
export function _viderFileCarte() { enAttente.clear(); enRoute.clear(); epoque = epoqueVue = numero = suitEpoque = 0; finies.clear(); recus.clear(); }
/** Pour les tests : un message de carte arrive d'un buddy. */
export function _recevoirCarte(m: MsgCarte, de: Voix) { recevoirCarte(m, de); }
/** « Reprendre ma carte » : je ne suis plus personne (jusqu'à ce qu'un buddy rallume sa carte). */
let ignore: string | null = null;
export function reprendreMaCarte() {
  if (!etat?.suit) return;
  if (etat.muette) { void raccrocher(); return; }
  ignore = etat.suit.id;
  changer({ ...etat, suit: null });
}
function recevoirCarte(m: MsgCarte, de: Voix) {
  if (!etat) return;
  const s = m.s ?? 0, n = m.n ?? 0;
  epoqueVue = Math.max(epoqueVue, s);
  if (etat.suit?.id === de.id) dernierMessageCarte = Date.now();
  if ('carteFin' in m) {
    if (s && s < (etat.suit?.id === de.id ? suitEpoque : 0)) return; // la fin d'une carte d'avant : il a rallumé depuis
    if (s) finies.set(de.id, Math.max(s, finies.get(de.id) ?? 0));
    if (ignore === de.id) ignore = null;
    if (etat.suit?.id === de.id) changer({ ...etat, suit: null });
    if (etat.muette && !etat.jeMontre && !etat.suit) { void raccrocher(); return; }
  } else {
    if (s && s <= (finies.get(de.id) ?? 0)) { noter('jeté (carte finie)', natureCarte(m), de.pseudo); return; } // en retard : cette carte est finie
    const k = `${de.id} ${natureCarte(m)}`, d = recus.get(k);
    if (s && n && d && d.s === s && n <= d.n) { if (natureCarte(m) !== 'carte') noterDetail('jeté (vieux)', natureCarte(m), `n${n}≤${d.n}`); return; } // doublon, ou plus vieux que le dernier reçu
    if (s && n) recus.set(k, { s, n });
    // J'ai allumé après lui : je garde la main, c'est lui qui s'éteindra en recevant la mienne.
    if (etat.jeMontre && s && epoque && (s < epoque || (s === epoque && de.id < moi().id))) return;
    // Je suis déjà une carte allumée après la sienne : la sienne s'éteint.
    if (s && etat.suit && etat.suit.id !== de.id && s < suitEpoque) return;
    if (ignore !== de.id) {
      // Un autre montre sa carte : la mienne s'éteint, une seule à la fois.
      if (etat.suit?.id !== de.id || etat.jeMontre) { epoque = 0; changer({ ...etat, suit: de, jeMontre: false }); }
      suitEpoque = s;
    }
  }
  if (ignore !== de.id) cartes.forEach((f) => f(m, de));
}

/**
 * 📍 Montrer du doigt (Seb, 27/11) : chacun a UN repère, une épingle fine dont la pointe est l'endroit exact. Un appui
 * sur la carte le pose ou le déplace ; appui long dessus puis glisser le déplace, les autres le voient bouger ; un
 * appui bref dessus montre ✕ pour l'enlever. C'est un état écrasable : chaque message porte toute la position et un
 * numéro croissant `dn` ; celui qui reçoit jette un numéro dépassé (le glissé part en « rapide », sans ordre garanti,
 * la position lâchée en « sûr »). Il repart vers qui arrive, et tout s'efface à la fin de l'appel.
 */
let monDoigt: [number, number] | null = null, doigtN = 0, doigtPost = 0;
const doigtsRecus = new Map<string, number>();
function envoyerDoigt(sur: boolean) {
  if (!branche() || !connectee) return;
  doigtN = Math.max(Date.now(), doigtN + 1);
  if (parServeur) {
    // En plein glissé, un POST tous les 250 ms au plus ; la position lâchée part toujours (le serveur jette les vieux `dn`).
    if (!sur && Date.now() - doigtPost < 250) return;
    doigtPost = Date.now();
    void api('POST', `/cartes/${parServeur.carte}/doigt`, { doigt: monDoigt, dn: doigtN }).catch(() => undefined);
    return;
  }
  if (!salle) return;
  void salle.localParticipant.publishData(new TextEncoder().encode(JSON.stringify({ doigt: monDoigt, dn: doigtN })), { reliable: sur }).catch(() => undefined);
}
function recevoirDoigt(pos: [number, number] | null, dn: number, de: Voix) {
  if (dn) {
    if (dn <= (doigtsRecus.get(de.id) ?? 0)) return; // plus vieux que le dernier reçu
    doigtsRecus.set(de.id, dn);
  }
  doigts.forEach((f) => f({ id: de.id, qui: de.pseudo, pos }));
}
/** Pour les tests : un repère arrive d'un buddy. */
export function _recevoirDoigt(pos: [number, number] | null, dn: number, de: Voix) { recevoirDoigt(pos, dn, de); }
/** Poser ou déplacer mon repère ; `lache` : position finale (envoi sûr), sinon en plein glissé (envoi rapide). */
export function montrer(lon: number, lat: number, lache = true) {
  if (!branche() || etat?.phase !== 'en_ligne') return false;
  monDoigt = [Math.round(lon * 1e5) / 1e5, Math.round(lat * 1e5) / 1e5];
  envoyerDoigt(lache);
  doigts.forEach((f) => f({ id: moi().id, qui: moi().pseudo, pos: monDoigt, moi: true }));
  return true;
}
/** ✕ sur mon repère : il disparaît chez tout le monde. */
export function effacerDoigt() {
  if (!branche() || !monDoigt) return;
  monDoigt = null;
  envoyerDoigt(true);
  doigts.forEach((f) => f({ id: moi().id, qui: '', pos: null, moi: true }));
}
