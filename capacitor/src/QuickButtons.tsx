import { doubleTapEnabled, setDoubleTapEnabled } from './trails/traceWake';
import { ACTIVITY_ICON, type Activity } from './activity';
import type { BaseMode } from './config';
import { useEffect, useRef, useState } from 'react';
import type { GeolocateControl } from 'maplibre-gl';
import { App as CapApp } from '@capacitor/app';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { DRONE_HELP, DRONE_LEGEND, ICON_HELP, SLOPE_LEGEND, SLOPE_TAGS_HELP, type IconKey } from './iconHelp';
import { choisirNiveau, faconIcones, iconesAGauche, niveauIcones, type Facon, type Niveau } from './doigt';
import { Joystick, type Zone } from './Joystick';
import { useColonneCentree } from './colonneCentree';

/** Plugins natifs (android/.../PocketMode.java et BatterySettings.java, identiques côté Kotlin). */
const PocketMode = registerPlugin<{
  get(): Promise<{ on: boolean }>; set(o: { on: boolean }): Promise<{ on: boolean }>;
  addListener(e: 'pocket', f: (r: { black: boolean }) => void): Promise<{ remove: () => Promise<void> }>;
}>('PocketMode');
/** Plugin natif (android/.../PhotoCapture.java, identique côté Kotlin) : ouvre l'application Appareil photo. */
import { Photo } from './buddies/photoPrise';
import { CameraIcon } from './TriPhotos';
import { IconeSuisCarte } from './buddies/IconeSuisCarte';
import { PositionIcon } from './buddies/Positions';
import { EpingleOndesIcon, VoitureOndesIcon } from './buddies/EpinglePartagee';
import { CroixFermer } from './CroixFermer';
import { useDeplacer } from './deplacer';
/** Plugin natif (shared/Weather.java) : ouvre l'appli Météo-France, ou sa page Météo montagne. */
const Weather = registerPlugin<{ open(o: { mountain: boolean }): Promise<void> }>('Weather');
const BatterySettings = registerPlugin<{ open(o: { what: string }): Promise<void>; airplane(): Promise<{ on: boolean }> }>('BatterySettings');

type WatchState = 'OFF' | 'ACTIVE_LOCK' | 'WAITING_ACTIVE' | 'ACTIVE_ERROR' | 'BACKGROUND' | 'BACKGROUND_ERROR';

/**
 * Boutons toujours visibles sur la carte, même en mode nature : me localiser, mode avion, mode poche.
 * Android interdit à une appli de basculer le mode avion : le bouton montre son état et ouvre le réglage.
 */
export interface QuickProps {
  geo: GeolocateControl | null;
  onToast: (msg: string) => void;
  onDraw?: () => void;
  onSearch: () => void;
  /** 🗺 Partager ma carte, sous la loupe (Seb, 27/11) ; verte pendant le partage. */
  onCarte?: () => void; carteOn?: boolean;
  /** Ma position, sous la loupe (Seb, 28/11) : appui = partager (à qui ?) ou arrêter ; appui long = sa documentation (Seb, 5/12). */
  positionOn?: boolean; onPosition?: () => void;
  /** Ma voiture, dans Partages (Seb, 5/12) : un appui la gare là où je suis, un autre l'enlève. */
  voitureOn?: boolean; onVoiture?: () => void;
  /** Partager une épingle (Seb, 5/12) : piquer la vraie épingle des traces, son texte, à qui. */
  onEpingle?: () => void;
  /** 🗺 : appui = fond suivant ; appui long = choisir le fond. */
  onBaseLayer: () => void;
  /** Fonds de carte permis (version Play : Plan IGN seul, sauf SCAN 25 débloqué). */
  fonds: BaseMode[];
  baseLayer: BaseMode; onPickBaseLayer: (m: BaseMode) => void;
  slopes: boolean; onSlopes: (on: boolean) => void;
  shade: boolean; onShade: (on: boolean) => void;
  soleil: boolean; onSoleil: (on: boolean) => void;
  /** Vue 3D : 🗻 (variante de ⛰) incline la carte ; 🧭 sous la flèche, tant qu'elle est inclinée ou tournée, la remet à plat. */
  tilted: boolean; onTilt3d: () => void; onFlat: () => void;
  /** 🌲 à gauche de 🌗 : forêts par essence de la zone affichée ; allumé quand elles sont sur la carte. */
  forests: boolean; onForests: () => void;
  /** Drone à gauche de 🌲 : zones interdites ou limitées aux drones de loisir (carte DGAC). */
  drones: boolean; onDrones: (on: boolean) => void;
  /** Sommets (Seb, 5/12) : la caméra nomme les sommets visibles (spec/sommets-camera.md). */
  onSommets?: () => void;
  /** Calque « Hors ligne » : zones gardées sur le téléphone et toutes les traces (Seb, 26/11). */
  offline: boolean; onOffline: (on: boolean) => void;
  /** 👥 Buddies (spec/buddies.md §5.1) ; pastille = nombre de groupes qui ont bougé. */
  onBuddies: () => void;
  /** Sortie ouverte sur la carte : pas de ✕ « Quitter l'appli », le ‹ de son bandeau suffit (Seb, 26/11). */
  /** ✕ revient à l'écran d'avant (sortie ouverte sur la carte) au lieu de quitter l'appli (Seb, 26/11). */
  onFermer?: () => void;
  nouveautes: number;
  /** ⛷ 💬 : question en texte sur les sorties skitour. */
  onSkiText: () => void;
  /** ⛷ 🚵 🚴 🚲 🥾 : appui long = choisir l'activité ; toucher ouvre les sorties ou les itinéraires de l'écran. */
  activity: Activity; onActivity: (a: Activity) => void; onTopos: () => void;
  /** Météo posée sur la carte (icône 🌦, avec 🏔 météo montagne à sa gauche) ; appui long : ouvre l'appli Météo-France. */
  weather: boolean; onWeather: (on: boolean) => void;
  /** ⑂ Écran rallumé avant les carrefours pendant le suivi d'une trace (à gauche de 👖). */
  junctionWake: boolean; onJunctionWake: (on: boolean) => void;
  /** Vibration quand on quitte la trace suivie (à gauche de ⑂). */
  offVibrate: boolean; onOffVibrate: (on: boolean) => void;
  /** Trace commencée : pastille sur Traces (maquette B), verte ▶ en cours, orange ⏸ en pause. */
  traceState: 'none' | 'run' | 'pause';
  /** Pendant une trace (§7.41) : la photo est gardée sur le téléphone, posée sur la trace ; compteur sur le bouton. */
  onPhoto?: () => void;
  photosEnCours?: number;
  /** Hors de France : nom de la carte du pays au centre (« Carte suisse »…), sinon null. */
  pays: string | null;
}

/** Partager : un point plein qui envoie vers deux autres, ondes à droite, au trait (choix C de Seb, 3/12). */
function PartageIcon() {
  return <svg viewBox="0 0 32 32" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="6.5" cy="16" r="3.2" fill="currentColor" /><circle cx="16" cy="9" r="2.6" /><circle cx="16" cy="23" r="2.6" />
    <path d="M9.2 14l4.6-3.4M9.2 18l4.6 3.4" /><path d="M22 11a7 7 0 0 1 0 10" /><path d="M26.5 7.5a12 12 0 0 1 0 17" opacity=".55" /></svg>;
}
/** Batterie au trait : toutes les économies de batterie (Seb, 3/12). */
function BatterieIcon() {
  return <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="7" y="4.5" width="10" height="17" rx="2" /><path d="M10 2.5h4" /><path d="M10 16.5h4M10 12.5h4" /></svg>;
}
const ACTIVITY_LABEL: Record<Activity, string> = { ski: 'Sorties ski', vtt: 'Itinéraires VTT', route: 'Circuits vélo de route', gravel: 'Circuits gravel', rando: 'Randos' };
/** Mot du mode apprentissage (Seb, 30/11). */
const ACTIVITY_MOT: Record<Activity, string> = { ski: 'Ski', vtt: 'VTT', route: 'Vélo', gravel: 'Gravel', rando: 'Rando' };
/** Les 3 vélos se ressemblent : un petit mot sous l'icône, dans la pastille (Seb, 2/12, version B). */
const VELO_MOT: Partial<Record<Activity, string>> = { vtt: 'VTT', route: 'Route', gravel: 'Gravel' };
const activiteIcone = (a: Activity) => VELO_MOT[a]
  ? <><span className="velo-ico">{ACTIVITY_ICON[a]}</span><span className="velo-mot">{VELO_MOT[a]}</span></>
  : ACTIVITY_ICON[a];

/** Icône « double tap pour allumer l'écran » (maquette B) : un doigt qui tape, deux ondes, « ×2 » en rouge. Même dessin côté Kotlin : ic_double_tap.xml. */
export const DoubleTapIcon = ({ size = 34 }: { size?: number }) => (
  <svg viewBox="0 0 56 56" width={size} height={size} aria-hidden="true">
    <circle cx="24" cy="15" r="5" fill="none" stroke="#1d6fe0" strokeWidth="2.4" />
    <circle cx="24" cy="15" r="10" fill="none" stroke="#1d6fe0" strokeWidth="2" />
    <path d="M20 52V26a4 4 0 0 1 8 0V37l9 2a4 4 0 0 1 3 5l-3 8" fill="#ffd2a8" stroke="#8a5a2b" strokeWidth="2" strokeLinejoin="round" />
    <path d="M38 6l5 5M43 6l-5 5M46 7.5a2.6 2.6 0 0 1 5 1c0 1.5-1 2.5-5 6.5h5.5" stroke="#e53935" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </svg>
);

/** Icône ⑂ « écran aux carrefours » (maquette A choisie par Seb) : téléphone allumé avec une fourche, rayons. Même dessin côté Kotlin : ic_carrefour.xml. */
export const JunctionWakeIcon = ({ size = 34 }: { size?: number }) => (
  <svg viewBox="0 0 56 56" width={size} height={size} aria-hidden="true">
    <rect x="14" y="4" width="28" height="48" rx="5" fill="#263238" />
    <rect x="17" y="9" width="22" height="37" rx="2" fill="#ffe27a" />
    <path d="M28 43V30M28 30L21 17M28 30L35 17" stroke="#7b3fe4" strokeWidth="3.2" strokeLinecap="round" fill="none" />
    <g stroke="#f5a400" strokeWidth="2.6" strokeLinecap="round">
      <path d="M6 14l4 3M4 28h5M6 42l4-3M50 14l-4 3M52 28h-5M50 42l-4-3" />
    </g>
  </svg>
);

/** Icône « vibration hors trace » (maquette C) : téléphone penché qui vibre, la trace et moi (point rouge) en dehors. Même dessin côté Kotlin : ic_vibre_hors_trace.xml. */
export const OffTrackVibrateIcon = ({ size = 34 }: { size?: number }) => (
  <svg viewBox="0 0 56 56" width={size} height={size} aria-hidden="true">
    <g transform="rotate(-12 28 28)">
      <rect x="16" y="8" width="24" height="40" rx="5" fill="#263238" />
      <rect x="19" y="13" width="18" height="29" rx="2" fill="#e3f2fd" />
      <path d="M24 34V26M24 26L20 19" stroke="#7b3fe4" strokeWidth="2.6" strokeLinecap="round" fill="none" />
      <circle cx="34" cy="22" r="3.2" fill="#e53935" />
    </g>
    <g stroke="#e53935" strokeWidth="2.6" strokeLinecap="round" fill="none">
      <path d="M8 20a14 14 0 0 0 0 16M4 16a20 20 0 0 0 0 24M48 20a14 14 0 0 1 0 16M52 16a20 20 0 0 1 0 24" />
    </g>
  </svg>
);

/** Icône drone au trait, vu de face : hélices, bras, corps, caméra et pieds (maquette « Drone B », Seb 26/11). */
const DroneIcon = () => (
  <svg viewBox="0 0 48 48" width="30" height="30" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 14h14M30 14h14M11 14v4M37 14v4M11 18h26" />
    <rect x="18" y="16" width="12" height="7" rx="2.5" />
    <path d="M19 23l-4 8M29 23l4 8M12 31h6M30 31h6" />
    <circle cx="24" cy="27.5" r="2.4" />
  </svg>
);

/** Icône du calque « Hors ligne » : carrés gardés et une trace, comme sur la carte (maquette « B », Seb 26/11). */
const OfflineLayerIcon = () => (
  <svg viewBox="0 0 48 48" width="30" height="30" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
    <rect x="6" y="6" width="36" height="36" rx="3" />
    <path d="M18 6v36M30 6v36M6 18h36M6 30h36" strokeWidth="1.4" />
    <path d="M8 40c6-2 6-10 12-12s10 2 14-6 4-10 6-14" strokeWidth="3.2" />
  </svg>
);

/** Icône « Traces » (Seb, 4/12, maquette D1) : le crayon ✏ d'avant (glyphe de DejaVu Sans, licence libre) et une trace
 *  qui part de sa pointe. */
const TracesIcon = () => (
  <svg viewBox="0 0 1760 1500" width="30" height="26" aria-hidden="true" fill="currentColor">
    <path transform="translate(-53,1186) scale(1,-1)" d="M1429 788Q1424 795 1414 801Q1414 801 1204 927Q1204 894 1183 874Q1234 818 1234.0 746.0Q1234 674 1183 618Q1204 598 1204 565Q1204 565 1414 691Q1424 697 1429 704Q1436 713 1439.5 723.5Q1443 734 1443.0 746.0Q1443 758 1439.5 768.5Q1436 779 1429 788ZM322 638Q322 638 322 854Q322 854 228 966Q228 966 134 854Q134 854 134 638Q134 638 228 526Q228 526 322 638ZM53 886Q53 886 228 1086Q228 1086 1078 1086Q1078 1086 1678 746Q1678 746 1078 406Q1078 406 228 406Q228 406 53 606Q53 606 53 886ZM382 906H1074Q1099 931 1099 954Q1099 981 1064 1006H302ZM1094 826H412V666H1094Q1144 690 1144.0 746.0Q1144 802 1094 826ZM193 816Q200 830 209.0 838.0Q218 846 228.0 846.0Q238 846 247.0 838.0Q256 830 263 816Q271 801 274.5 783.5Q278 766 278.0 746.0Q278 726 274.5 708.5Q271 691 263 676Q256 662 247.0 654.0Q238 646 228.0 646.0Q218 646 209.0 654.0Q200 662 193 676Q185 691 181.5 708.5Q178 726 178.0 746.0Q178 766 181.5 783.5Q185 801 193 816ZM382 586 302 486H1064Q1099 511 1099 538Q1099 561 1074 586Z" />
    <path d="M1625 440C1700 560 1380 700 1460 900S1760 1080 1700 1420" fill="none" stroke="currentColor" strokeWidth="110" strokeLinecap="round" />
  </svg>
);

/** Icône « Calques » : trois strates empilées (maquette « Calques A », Seb 26/11). Ouvre la ligne des calques. */
const LayersIcon = () => (
  <svg viewBox="0 0 48 48" width="30" height="30" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M24 7 42 16 24 25 6 16Z" /><path d="M6 24l18 9 18-9" /><path d="M6 32l18 9 18-9" />
  </svg>
);

/** Haut et bas de l'écran utilisables (hors barre d'état et barre de navigation du téléphone), à 8 px des bords. */
function zoneSure(): { haut: number; bas: number } {
  const sonde = document.createElement('div');
  sonde.style.cssText = 'position:fixed;visibility:hidden;top:env(safe-area-inset-top,0px);bottom:env(safe-area-inset-bottom,0px)';
  document.body.appendChild(sonde);
  const cs = getComputedStyle(sonde);
  const haut = parseFloat(cs.top) || 0, bas = parseFloat(cs.bottom) || 0;
  sonde.remove();
  return { haut: haut + 8, bas: window.innerHeight - bas - 8 };
}

/** Icône « Sommets » (maquette sommets-camera, Seb 5/12) : un sommet au trait et un fanion planté dessus. */
const SommetsIcon = () => (
  <svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M2 20 9 9l3 4 3-5 7 12Z" /><path d="M15 8V3" /><path d="M15 3h4l-1 1.5 1 1.5h-4" />
  </svg>
);

/** Icône vue 3D : un sommet au trait et « 3D » écrit dessous (maquette « 3D A », Seb 26/11). */
const View3dIcon = () => (
  <svg viewBox="0 0 48 48" width="30" height="30" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M5 28 17 10l6 8 4-5 13 15" />
    <text x="24" y="45" fontSize="16" fontWeight="800" fill="currentColor" stroke="none" textAnchor="middle" fontFamily="Roboto, Arial, sans-serif">3D</text>
  </svg>
);

/** Icône pentes : triangle plein et « pente » écrit dessous (maquette « Pente B », Seb 26/11). */
/** Ombres (Seb, 5/12) : le film d'une journée, une montagne et un soleil-horloge. */
const OmbresIcon = () => (
  <svg viewBox="0 0 48 48" width="30" height="30" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 40 17 18l8 12 6-8 13 18Z" />
    <circle cx="34" cy="11" r="7" />
    <path d="M34 7v4l3 2" />
  </svg>
);

/** Soleil (Seb, 5/12) : la statistique, une montagne à la face hachurée (ombre) et un soleil fixe. */
const SoleilIcon = () => (
  <svg viewBox="0 0 48 48" width="30" height="30" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 42 20 14l16 28Z" />
    <path d="M20 14 17 42M9 34h8.6M13 27h5" />
    <circle cx="37" cy="11" r="4.5" />
    <path d="M37 2.5v2M37 17.5v2M28.5 11h2M43.5 11h2M31 5l1.4 1.4M41.6 15.6 43 17M43 5l-1.4 1.4M32.4 15.6 31 17" />
  </svg>
);

const SlopeIcon = () => (
  <svg viewBox="0 0 48 48" width="30" height="30" aria-hidden="true">
    <path d="M24 4 38 27H10Z" fill="currentColor" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
    <text x="24" y="44" fontSize="15" fontWeight="800" fill="currentColor" textAnchor="middle" fontFamily="Roboto, Arial, sans-serif">pente</text>
  </svg>
);

/** Icône Buddies : deux bustes côte à côte, bleu foncé devant, bleu clair derrière (le 👥 des maquettes, Seb 26/11).
 * Dessinée ici parce que l'émoji 👥 sort tout noir sur certains téléphones. */
/** Chevron au trait des façons au glissé (pastille du haut et languettes soudées). */
const Chevron = ({ vers }: { vers: 'haut' | 'bas' | 'gauche' | 'droite' }) => (
  <svg className="gl-chevron" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"
    style={{ transform: `rotate(${{ haut: 0, droite: 90, bas: 180, gauche: 270 }[vers]}deg)` }} aria-hidden="true"><path d="M6 15l6-6 6 6" /></svg>
);
const BuddiesIcon = () => (
  <svg viewBox="0 0 48 48" width="30" height="30" aria-hidden="true">
    <g fill="#1d9bf0">
      <ellipse cx="31" cy="18" rx="8.5" ry="10.5" />
      <path d="M18 41v-6c0-5 4-7 7-7h12c3 0 7 2 7 7v6Z" />
    </g>
    <g fill="#1a6fd0">
      <ellipse cx="16" cy="18" rx="8.5" ry="10.5" />
      <path d="M3 41v-6c0-5 4-7 7-7h12c3 0 7 2 7 7v6Z" />
    </g>
  </svg>
);

/** Icône « me localiser » : cercle traversé d'une croix horizontale et verticale, point au centre (même dessin côté Kotlin : ic_locate.xml). */
const LocateIcon = () => (
  <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
    <circle cx="12" cy="12" r="7" />
    <path d="M12 1.5v6M12 16.5v6M1.5 12h6M16.5 12h6" />
    <circle cx="12" cy="12" r="1.8" fill="currentColor" stroke="none" />
  </svg>
);

const ACTIVITIES = Object.keys(ACTIVITY_ICON) as Activity[];

export function QuickButtons({ onFermer, geo, onToast, onDraw, onSearch, onCarte, carteOn, positionOn, onPosition, voitureOn, onVoiture, onEpingle, onBaseLayer, fonds, baseLayer, onPickBaseLayer, slopes, onSlopes, shade, onShade, soleil, onSoleil, tilted, onTilt3d, onFlat, forests, onForests, drones, onDrones, onSommets, offline, onOffline, onBuddies, nouveautes, onSkiText, activity, onActivity, onTopos, weather, onWeather, junctionWake, onJunctionWake, offVibrate, onOffVibrate, traceState, pays, onPhoto, photosEnCours = 0 }: QuickProps) {
  // Trois marches (Seb, 30/11) : rangé, icônes seules, icônes + mots ; flèche ou joystick, voir doigt.ts. Choix gardé.
  const [niveau, setNiveau] = useState<Niveau>(niveauIcones);
  // Seb, 5/12 17 h 48 : en « rose », passer de la carte à Buddies donnait un écran noir sur son téléphone, sans moyen de
  // revenir au profil. Cause pas reproduite ici : tant qu'elle n'est pas comprise, « rose » s'affiche comme « pastille ».
  const faconSure = () => { const f = faconIcones(); return f === 'rose' ? 'pastille' : f; };
  const [facon, setFacon] = useState<Facon>(faconSure);
  useEffect(() => {
    const n = () => setNiveau(niveauIcones()), f = () => setFacon(faconSure());
    window.addEventListener('iconesNiveau', n); window.addEventListener('faconIcones', f);
    return () => { window.removeEventListener('iconesNiveau', n); window.removeEventListener('faconIcones', f); };
  }, []);
  const wide = niveau > 0;
  const native = Capacitor.isNativePlatform();
  const [watch, setWatch] = useState<WatchState>('OFF');
  const [airplane, setAirplane] = useState(false);
  const [pocket, setPocket] = useState(false);
  // Duos : ✈ seul d'habitude, un appui le « déplie » et 👖 apparaît à sa gauche ; de même Calques puis la ligne des calques, 🌦 puis 🏔.
  // Ensuite chaque icône bascule son mode ; toucher ailleurs replie. La colonne ne bouge pas (alignée à droite).
  const [pairOpen, setPairOpen] = useState<'avion' | 'relief' | 'meteo' | 'partage' | null>(null);
  const pair = pairOpen === 'avion', relief = pairOpen === 'relief', meteo = pairOpen === 'meteo', partage = pairOpen === 'partage';
  // Bulle du double tap : l'appli ne peut pas activer ce réglage, elle explique et ouvre les réglages du téléphone.
  const [dtBubble, setDtBubble] = useState(false);
  // Bouton « Double tap » sélectionnable comme ses voisins (Seb, 5/12) : allumé = pendant une trace, double tap sur la
  // carte éteint l'écran ; le rallumage par double tap reste un réglage du téléphone (bulle).
  const [dtOn, setDtOn] = useState(doubleTapEnabled);
  const colonneRef = useRef<HTMLDivElement>(null);
  useColonneCentree(colonneRef);
  const pairRef = useRef<HTMLDivElement>(null);
  const reliefRef = useRef<HTMLDivElement>(null);
  const meteoRef = useRef<HTMLDivElement>(null);
  const partageRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!pairOpen) return;
    const ref = pairOpen === 'avion' ? pairRef : pairOpen === 'relief' ? reliefRef : pairOpen === 'partage' ? partageRef : meteoRef;
    // Le joystick ou la flèche qui ajoutent les mots ne referment pas le sous-menu : il se déplie avec (Seb, 4/12).
    const close = (e: PointerEvent) => {
      if ((e.target as Element).closest?.('.joystick, .toggle.arrow')) return;
      if (!ref.current?.contains(e.target as Node)) setPairOpen(null);
    };
    document.addEventListener('pointerdown', close, true);
    return () => document.removeEventListener('pointerdown', close, true);
  }, [pairOpen]);
  useEffect(() => { if (niveau === 0) setPairOpen(null); }, [niveau]);

  useEffect(() => {
    if (!geo) return;
    const read = () => setWatch(((geo as unknown as { _watchState?: WatchState })._watchState) ?? 'OFF');
    const evts = ['geolocate', 'error', 'trackuserlocationstart', 'trackuserlocationend'] as const;
    evts.forEach((e) => geo.on(e, read));
    read();
    return () => evts.forEach((e) => geo.off(e, read));
  }, [geo]);

  // Centrage gardé (demande de Seb) : après ◎, la carte reste centrée sur moi tant que je ne touche à rien,
  // même après extinction et rallumage de l'écran. Un toucher (carte ou bouton) dans la seconde et demie qui
  // précède la perte du centrage = choix de l'utilisateur ; sinon (écran éteint, GPS perdu, appli en arrière-plan)
  // on recentre tout seul.
  const pocketPaused = useRef(false);
  const wantCenter = useRef(false);
  const lastTouch = useRef(0);
  /** Recentrages automatiques ratés d'affilée (GPS refusé…) : on abandonne à 3 au lieu de boucler. */
  const retries = useRef(0);
  useEffect(() => {
    if (!geo) return;
    const state = () => (geo as unknown as { _watchState?: WatchState })._watchState ?? 'OFF';
    const touch = () => { lastTouch.current = Date.now(); };
    document.addEventListener('pointerdown', touch, true);
    const recenter = () => {
      if (!wantCenter.current || pocketPaused.current || document.hidden || retries.current >= 3) return;
      const st = state();
      if (st === 'OFF' || st === 'BACKGROUND' || st === 'BACKGROUND_ERROR') { retries.current++; void geo.trigger(); }
    };
    const onState = () => {
      const st = state();
      if (st === 'ACTIVE_LOCK' || st === 'WAITING_ACTIVE') { wantCenter.current = true; if (st === 'ACTIVE_LOCK') retries.current = 0; return; }
      if (st === 'ACTIVE_ERROR') return; // GPS perdu un moment : MapLibre recentre seul au retour
      if (Date.now() - lastTouch.current < 1500) wantCenter.current = false;
      else setTimeout(recenter, 300);
    };
    const evts = ['geolocate', 'error', 'trackuserlocationstart', 'trackuserlocationend'] as const;
    evts.forEach((e) => geo.on(e, onState));
    const visible = () => { if (!document.hidden) setTimeout(recenter, 500); };
    document.addEventListener('visibilitychange', visible);
    const sub = CapApp.addListener('resume', () => setTimeout(recenter, 500));
    return () => {
      document.removeEventListener('pointerdown', touch, true);
      document.removeEventListener('visibilitychange', visible);
      evts.forEach((e) => geo.off(e, onState));
      void sub.then((x) => x.remove());
    };
  }, [geo]);

  // Écran noir dans la poche : on coupe le GPS du bouton ◎ (gros consommateur) et on le relance au réveil.
  // L'enregistrement d'une sortie, lui, continue (sinon la trace aurait des trous).
  useEffect(() => {
    if (!native || !geo) return;
    const state = () => (geo as unknown as { _watchState?: WatchState })._watchState ?? 'OFF';
    const sub = PocketMode.addListener('pocket', ({ black }) => {
      if (black && state() !== 'OFF') {
        pocketPaused.current = true;
        for (let i = 0; i < 2 && state() !== 'OFF'; i++) void geo.trigger();
      } else if (!black && pocketPaused.current) {
        pocketPaused.current = false;
        if (state() === 'OFF') void geo.trigger();
      }
    });
    return () => { void sub.then((s) => s.remove()); };
  }, [native, geo]);

  useEffect(() => {
    if (!native) return;
    const refresh = () => {
      BatterySettings.airplane().then((r) => setAirplane(r.on)).catch(() => {});
      PocketMode.get().then((r) => setPocket(r.on)).catch(() => {});
    };
    refresh();
    const sub = CapApp.addListener('resume', refresh);
    return () => { void sub.then((s) => s.remove()); };
  }, [native]);

  const locating = watch !== 'OFF';
  const openWeather = (mountain: boolean) => {
    if (native) Weather.open({ mountain }).catch((e) => onToast(String((e as Error).message ?? e)));
    else window.open(mountain ? 'https://meteofrance.com/meteo-montagne' : 'https://meteofrance.com/', '_blank');
  };
  // Appui long sur la flèche : aide (une étiquette à gauche de chaque icône) ; toucher n'importe où la ferme.
  const [help, setHelp] = useState(false);
  // Les sous-menus sont centrés en hauteur sur leur bouton (Seb, 5/12 ; avant : ils montaient) ; sur un écran bas, la
  // colonne la plus longue (Calques) se décale juste ce qu'il faut pour rester dans l'écran.
  useEffect(() => {
    // Seb, 5/12 : l'écart se compte depuis le bouton le plus large de la colonne (avec les mots, Partages dépasse Calques),
    // sinon le sous-menu touche les boutons voisins. Refait après l'ouverture des mots (leur largeur s'anime).
    const placer = () => {
      const colonne = [...document.querySelectorAll<HTMLElement>('.quick-reste > button, .quick-reste > .pair > button, .quick-reste > .ligne > button, .quick-reste > .ligne > .pair > button')]
        .map((b) => b.getBoundingClientRect());
      for (const el of document.querySelectorAll<HTMLElement>('.quick .sous')) {
        const pere = el.parentElement!.getBoundingClientRect();
        const depasse = iconesAGauche() ? Math.max(...colonne.map((r) => r.right)) - pere.right : pere.left - Math.min(...colonne.map((r) => r.left));
        el.style.setProperty('--sous-ecart', `${Math.max(0, depasse)}px`);
        // Centré sur son bouton par le CSS (Seb, 5/12) ; s'il dépasse en haut ou en bas, on le décale juste ce qu'il faut.
        el.style.transform = '';
        const r = el.getBoundingClientRect();
        // Seb, 5/12 : « Sommets » ne s'ouvrait pas : le haut du sous-menu Calques était sous la barre d'état du téléphone
        // (l'appli dessine jusqu'au bord de l'écran). On garde le sous-menu entre les barres du téléphone ; trop haut
        // pour tenir, c'est son bouton du haut qui reste visible.
        const { haut, bas } = zoneSure();
        const decale = r.top < haut ? haut - r.top : r.bottom > bas ? Math.max(bas - r.bottom, haut - r.top) : 0;
        if (decale) el.style.transform = `translateY(calc(-50% + ${decale}px))`;
      }
    };
    const id = requestAnimationFrame(placer);
    const apres = setTimeout(placer, 400);
    return () => { cancelAnimationFrame(id); clearTimeout(apres); };
  }, [pairOpen, niveau, activity]);
  const fermer = () => { if (onFermer) onFermer(); else if (native) void CapApp.exitApp(); else onToast('Quitter : seulement dans l’appli'); };
  const press = useRef<{ timer: ReturnType<typeof setTimeout> | null; long: boolean }>({ timer: null, long: false });
  const all = help || wide;
  const wx = useRef<{ timer: ReturnType<typeof setTimeout> | null; long: boolean }>({ timer: null, long: false });
  // Appui long sur une icône : bulle d'aide à sa gauche (pour ⛰, la légende des couleurs en degrés) ; toucher ailleurs la ferme.
  const [tip, setTip] = useState<{ key: IconKey; top: number; right?: number; left?: number; maxWidth: number; maxHeight?: number } | null>(null);
  const deplaceTip = useDeplacer(tip?.key);
  const tipPress = useRef<{ timer: ReturnType<typeof setTimeout> | null; long: boolean }>({ timer: null, long: false });
  /** Calques qui ne marchent qu'en France : grisés ailleurs, un appui le dit (Seb, 3/12). */
  const franceSeule = (nom: string) => onToast(`${nom} : en France seulement pour l'instant`);
  const lp = (key: IconKey) => {
    const stop = () => { if (tipPress.current.timer) { clearTimeout(tipPress.current.timer); tipPress.current.timer = null; } };
    return {
      onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
        stop(); tipPress.current.long = false;
        const el = e.currentTarget;
        tipPress.current.timer = setTimeout(() => {
          tipPress.current.long = true;
          const r = el.getBoundingClientRect();
          // Seb, 5/12 : la documentation ne va que sur la carte, jamais sur une icône. On mesure toutes les icônes à
          // l'écran (colonne et sous-menu ouvert) : la bulle se met à côté d'elles s'il reste assez de large, sinon
          // dessous, sur toute la largeur.
          const icones = [...document.querySelectorAll<HTMLElement>('.quick button')]
            .filter((b) => !b.closest('.quick-reste:not(.ouverte)')).map((b) => b.getBoundingClientRect()).filter((x) => x.width > 0);
          const bord = iconesAGauche() ? Math.max(...icones.map((x) => x.right)) : Math.min(...icones.map((x) => x.left));
          const side = iconesAGauche() ? window.innerWidth - bord - 16 : bord - 16;
          const bas = Math.max(...icones.map((x) => x.bottom)) + 8;
          if (side < 160 && window.innerHeight - bas >= 90) { setTip({ key, top: bas, left: 8, maxWidth: window.innerWidth - 16, maxHeight: window.innerHeight - bas - 8 }); return; }
          setTip({ key, top: Math.max(8, Math.min(r.top, window.innerHeight - 260)), ...(iconesAGauche()
            ? { left: bord + 8, maxWidth: Math.max(side, 120) }
            : { right: window.innerWidth - bord + 8, maxWidth: Math.max(side, 120) }) });
        }, 550);
      },
      onPointerUp: stop, onPointerLeave: stop, onPointerCancel: stop,
      onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
      // Après un appui long, l'appui ne déclenche pas l'icône.
      onClickCapture: (e: React.MouseEvent) => { if (tipPress.current.long) { tipPress.current.long = false; e.stopPropagation(); e.preventDefault(); } },
    };
  };
  // Geste du pouce (Seb, 5/12) : glisser sur une icône de la colonne vers le milieu de l'écran = une marche de plus,
  // vers le bord = une de moins, comme le joystick (gardé : tout rangé, il n'y a plus rien à glisser). Un glissé ne
  // déclenche ni l'icône ni son appui long ; le joystick et la flèche gardent leur propre geste.
  // L'activité est exclusive, c'est le seul bouton qui marche autrement (Seb, 5/12 après-midi) : un appui ouvre le menu
  // de l'activité ; glisser dessus (à la place de l'ancien appui long) sort toutes les activités à côté, on en touche une,
  // toucher ailleurs ferme. Son appui long affiche sa documentation, comme pour toutes les icônes.
  const [pick, setPick] = useState<{ top: number; right?: number; left?: number; sur?: boolean } | null>(null);
  const glisse = useRef<{ id: number; x: number; y: number; fait: boolean; activite: HTMLElement | null } | null>(null);
  // Sans bouton (Seb, 5/12, façons « pastille » et « rose ») : le glissé fait aussi la croix (vers le haut) et Buddies
  // (vers le bas), sur n'importe quelle icône. `geste` dit ce que le doigt est en train de demander : la pastille du
  // haut ou la languette concernée le montre, avant même que le seuil soit passé.
  const auGlisse = facon === 'pastille' || facon === 'rose';
  type Geste = 'haut' | 'bas' | 'plus' | 'moins';
  const [geste, setGeste] = useState<Geste | null>(null);
  // Le nom du geste est celui du moment où il part : après, la marche a changé.
  const [gesteMot, setGesteMot] = useState('');
  const gesteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const motGeste = (g: Geste) => g === 'haut' ? 'Fermer' : g === 'bas' ? 'Buddies'
    : g === 'plus' ? (niveau === 0 ? 'Les icônes' : niveau === 1 ? 'Les mots' : '') : (niveau === 2 ? 'Icônes seules' : niveau === 1 ? 'Ranger' : '');
  const montrerGeste = (g: Geste | null, puisEffacer = false) => {
    if (gesteTimer.current) { clearTimeout(gesteTimer.current); gesteTimer.current = null; }
    setGeste(g);
    if (g) setGesteMot(motGeste(g));
    if (g && puisEffacer) gesteTimer.current = setTimeout(() => setGeste(null), 600);
  };

  const gesteDebut = (e: React.PointerEvent) => {
    const t = e.target as Element;
    if (help || !t.closest?.('button') || t.closest('.joystick, .toggle:not(.gl-pastille)')) { glisse.current = null; return; }
    glisse.current = { id: e.pointerId, x: e.clientX, y: e.clientY, fait: false, activite: t.closest<HTMLElement>('.qb-activite') };
    // Le doigt reste à l'icône même si la colonne rétrécit sous lui.
    try { (t.closest('button') as HTMLElement).setPointerCapture(e.pointerId); } catch { /* ignoré */ }
  };
  const gesteBouge = (e: React.PointerEvent) => {
    const g = glisse.current;
    if (!g || g.id !== e.pointerId || g.fait) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    // Seb, 5/12 18 h 15 : avec le joystick aussi, glisser sur une icône vers le haut fait la croix et vers le bas
    // Buddies, comme pousser le joystick ; ses côtés marchaient déjà.
    if (auGlisse || facon === 'joystick') {
      const vertical = Math.abs(dy) > Math.abs(dx);
      const sens: Geste = vertical ? (dy < 0 ? 'haut' : 'bas') : ((dx < 0) !== iconesAGauche() ? 'plus' : 'moins');
      // Dès 12 px on montre où va le geste ; il part à 24 px de côté, 36 px vers le bas, et 48 px vers le haut : fermer
      // par accident coûte plus cher que de rater une marche.
      const loin = Math.max(Math.abs(dx), Math.abs(dy));
      if (loin >= 12 && !(g.activite && !vertical)) { if (geste !== sens) montrerGeste(sens); } else if (geste) montrerGeste(null);
      if (vertical) {
        if (loin < (sens === 'haut' ? 48 : 36)) return;
        if (tipPress.current.timer) { clearTimeout(tipPress.current.timer); tipPress.current.timer = null; }
        g.fait = true;
        try { navigator.vibrate?.(10); } catch { /* ignoré */ }
        montrerGeste(sens, true); setPairOpen(null);
        if (sens === 'haut') fermer(); else onBuddies();
        return;
      }
    }
    // Plus tolérant (Seb, 5/12, « trop dur ») : 24 px suffisent (avant 40), et le pouce peut partir en biais jusqu'à 45°.
    if (Math.abs(dx) < 24 || Math.abs(dx) < Math.abs(dy)) return;
    if (tipPress.current.timer) { clearTimeout(tipPress.current.timer); tipPress.current.timer = null; }
    g.fait = true;
    if (auGlisse && !g.activite) montrerGeste((dx < 0) !== iconesAGauche() ? 'plus' : 'moins', true);
    if (g.activite) {
      const r = g.activite.getBoundingClientRect();
      try { navigator.vibrate?.(10); } catch { /* ignoré */ }
      setPairOpen(null);
      // Seb, 6/12 : toutes les activités sur une seule ligne, jamais sur un autre bouton. À côté du bouton s'il y a la
      // place ; sinon (avec les mots, le bouton est large) la ligne se pose sur le bouton lui-même, qu'elle remplace le
      // temps du choix : sur sa ligne il n'y a rien d'autre.
      const large = ACTIVITIES.length * 44 + (ACTIVITIES.length - 1) * 8;
      const place = (iconesAGauche() ? window.innerWidth - r.right : r.left) - 6 - 8;
      const bord = place >= large ? 6 : -r.width;
      setPick({ top: r.top + r.height / 2, sur: bord < 0, ...(iconesAGauche() ? { left: r.right + bord } : { right: window.innerWidth - r.left + bord }) });
      return;
    }
    const vers = (dx < 0) !== iconesAGauche() ? 1 : -1;
    const n = Math.max(0, Math.min(2, niveauIcones() + vers)) as Niveau;
    if (n !== niveauIcones()) { try { navigator.vibrate?.(10); } catch { /* ignoré */ } choisirNiveau(n); }
    // Une marche par glissé, même long : on sait toujours où on arrive.
    g.fait = true;
  };
  // Tout rangé : une languette large au milieu du bord (Seb, 5/12 : « on a des gants ») ; la tirer vers le milieu, ou
  // la toucher, ressort les icônes.
  const languette = useRef<{ id: number; x: number } | null>(null);
  const sortir = () => { languette.current = null; try { navigator.vibrate?.(10); } catch { /* ignoré */ } choisirNiveau(1); };
  // Doigt levé sans glisser : on oublie le geste (sinon, à la souris, dont le pointeur garde le même numéro, un simple
  // déplacement après un clic changeait de marche).
  // Au glissé, un geste commencé puis abandonné (le repère s'était allumé) ne déclenche pas l'icône sous le doigt.
  const gesteFin = () => {
    if (!glisse.current || glisse.current.fait) return;
    if (geste) { glisse.current.fait = true; montrerGeste(null); } else glisse.current = null;
  };

  // Façon « rose » : les flèches sont des languettes soudées aux icônes (Seb : « il faut que ce soit solide, qu'elles
  // aillent dans l'animation »). Elles vivent dans le bloc des icônes, qui les emporte quand il glisse ; on les cale sur
  // la première icône visible (la croix), la dernière (Buddies) et une du milieu (déplier), où qu'elles soient.
  const resteRef = useRef<HTMLDivElement>(null);
  const [soudures, setSoudures] = useState<{ haut: [number, number]; bas: [number, number]; cote: [number, number] } | null>(null);
  // Jamais de mesure à chaque rendu (Seb, 5/12 : écran noir en passant à Buddies en « rose », la mesure relançait un
  // rendu qui relançait la mesure) : on mesure à l'arrivée, puis seulement quand le bloc change de taille ou de contenu,
  // au pixel près, et jamais quand il est caché.
  useEffect(() => {
    const bloc = resteRef.current;
    if (facon !== 'rose' || !bloc) return;
    let id = 0;
    const caler = () => {
      const c = bloc.getBoundingClientRect();
      const bs = [...bloc.querySelectorAll<HTMLElement>('button')].filter((b) => !b.closest('.sous')).map((b) => b.getBoundingClientRect()).filter((r) => r.height > 0);
      if (!c.height || !bs.length) return;
      const premier = bs.reduce((a, b) => (b.top < a.top ? b : a)), dernier = bs.reduce((a, b) => (b.bottom > a.bottom ? b : a));
      const milieu = (premier.top + dernier.bottom) / 2;
      const m = bs.reduce((a, b) => (Math.abs((b.top + b.bottom) / 2 - milieu) < Math.abs((a.top + a.bottom) / 2 - milieu) ? b : a));
      const p = (x: number, y: number): [number, number] => [Math.round(x - c.left), Math.round(y - c.top)];
      const n = { haut: p(premier.left + premier.width / 2, premier.top), bas: p(dernier.left + dernier.width / 2, dernier.bottom),
        cote: p(iconesAGauche() ? m.right : m.left, m.top + m.height / 2) };
      setSoudures((a) => (a && JSON.stringify(a) === JSON.stringify(n) ? a : n));
    };
    const plusTard = () => { cancelAnimationFrame(id); id = requestAnimationFrame(caler); };
    plusTard();
    const taille = new ResizeObserver(plusTard);
    taille.observe(bloc);
    const contenu = new MutationObserver(plusTard);
    contenu.observe(bloc, { childList: true, subtree: true });
    bloc.addEventListener('animationend', plusTard);
    bloc.addEventListener('transitionend', plusTard);
    return () => { cancelAnimationFrame(id); taille.disconnect(); contenu.disconnect(); bloc.removeEventListener('animationend', plusTard); bloc.removeEventListener('transitionend', plusTard); };
  }, [facon]);
  const gesteClic = (e: React.MouseEvent) => {
    if (!glisse.current?.fait) return;
    glisse.current = null; e.stopPropagation(); e.preventDefault();
  };
  return (
    <>
    {tip && <div className="tip-close" onPointerDown={() => setTip(null)} onContextMenu={(e) => e.preventDefault()}>
      {/* Seb, 5/12 : seul un toucher en dehors la ferme, pour pouvoir faire défiler une documentation longue. */}
      <div className="icon-tip" {...deplaceTip.props} onPointerDown={(e) => { e.stopPropagation(); deplaceTip.props.onPointerDown(e); }}
        style={{ top: tip.top, right: tip.right, left: tip.left, maxWidth: tip.maxWidth, maxHeight: tip.maxHeight, ...deplaceTip.style }}>
        <b>{ICON_HELP[tip.key].title}</b>
        <CroixFermer onClick={() => setTip(null)} />
        <p>{ICON_HELP[tip.key].text}</p>
        {tip.key === 'slopes' && <>
          <ul className="slope-legend">
            {SLOPE_LEGEND.map((l) => <li key={l.label}><span style={{ background: l.color }} />{l.label}</li>)}
          </ul>
          <p>{SLOPE_TAGS_HELP}</p>
        </>}
        {tip.key === 'drones' && <>
          <ul className="slope-legend">
            {DRONE_LEGEND.map((l) => <li key={l.label}><span style={{ background: l.color }} />{l.label}</li>)}
          </ul>
          <p>{DRONE_HELP}</p>
        </>}
      </div>
    </div>}
    {pick && <div className="tip-close" onPointerDown={(e) => { if (e.target === e.currentTarget) setPick(null); }} onContextMenu={(e) => e.preventDefault()}>
      <div className="variants" style={{ top: pick.top, right: pick.right, left: pick.left }}>
        {ACTIVITIES.map((a) => <button key={a} className={`${a === activity ? 'sel' : ''}${VELO_MOT[a] ? ' velo' : ''}`} aria-label={ACTIVITY_LABEL[a]}
              onClick={() => { setPick(null); if (a !== activity) onActivity(a); }}>{activiteIcone(a)}</button>)}
      </div>
    </div>}
    {dtBubble && <div className="tip-close" onPointerDown={(e) => { if (e.target === e.currentTarget) setDtBubble(false); }} onContextMenu={(e) => e.preventDefault()}>
      <div className="icon-tip dt-bubble">
        <b>Double tap activé</b>
        <p>Pendant une trace, un double tap sur la carte éteint l'écran.</p>
        <p>Pour le rallumer par un double tap, active dans le téléphone « Appuyer deux fois pour allumer l'écran ». Sur Samsung : Fonctions avancées › Mouvements et gestes.</p>
        <div className="dt-actions">
          <button className="dt-off" onClick={() => setDtBubble(false)}>Fermer</button>
          <button className="dt-open" onClick={() => {
            setDtBubble(false);
            if (native) void BatterySettings.open({ what: 'doubletap' }); else onToast('Réglages : seulement dans l’appli');
          }}>Ouvrir les réglages</button>
        </div>
      </div>
    </div>}
    {help && <div className="help-close" onClick={() => setHelp(false)}><p className="help-haut">Touche n'importe où pour fermer l'aide</p></div>}
    <div ref={colonneRef} className={`quick${help ? ' help' : ''}${facon === 'joystick' ? ' joy' : ''}${auGlisse ? ` glisse-${facon}` : ''}`} onContextMenu={(e) => e.preventDefault()}
      onPointerDown={gesteDebut} onPointerMove={gesteBouge} onPointerUp={gesteFin} onPointerCancel={gesteFin} onClickCapture={gesteClic}>
      {facon === 'joystick' ? <Joystick nomBas="Buddies" help={help} onFermerAide={() => setHelp(false)} onAide={() => setHelp(true)}
        bas={<><BuddiesIcon />{nouveautes > 0 && <span className="nb-dot">{nouveautes}</span>}</>} onZone={(z: Zone) => {
        if (z === 'haut') { fermer(); return; }
        if (z === 'bas') { setPairOpen(null); onBuddies(); return; }
        // Le bord de l'écran range : à droite d'habitude, à gauche quand les icônes sont à gauche.
        const vers = (z === 'gauche') !== iconesAGauche() ? 1 : -1;
        choisirNiveau(Math.max(0, Math.min(2, niveau + vers)) as Niveau);
      }} /> : facon === 'rose' ? null : facon === 'pastille' ? (
      /* Façon « pastille » : pas un bouton à toucher, un rappel des quatre glissés ; pendant le geste elle montre ce
         qui va se passer. On peut aussi glisser dessus (seul repère quand tout est rangé) ; appui long : l'aide. */
      <button className={`toggle gl-pastille${geste ? ' actif' : ''}`} aria-label="Glisser : en haut la croix, en bas Buddies, de côté plus ou moins d'icônes"
        data-help="Glisse sur une icône · haut : la croix · bas : Buddies · côtés : plus ou moins d'icônes"
        onPointerDown={() => { press.current.long = false; press.current.timer = setTimeout(() => { press.current.long = true; setHelp(true); }, 550); }}
        onPointerUp={() => { if (press.current.timer) clearTimeout(press.current.timer); }}
        onPointerLeave={() => { if (press.current.timer) clearTimeout(press.current.timer); }}
        onPointerMove={() => { if (glisse.current && geste && press.current.timer) clearTimeout(press.current.timer); }}
        onContextMenu={(e) => e.preventDefault()}
        onClick={() => { if (press.current.long) { press.current.long = false; return; } if (help) setHelp(false); }}>
        {geste ? <><span className="gl-choix">{geste === 'haut' ? '✕' : geste === 'bas' ? <BuddiesIcon /> : <Chevron vers={(geste === 'plus') !== iconesAGauche() ? 'gauche' : 'droite'} />}</span>
          {!help && gesteMot && <span className="gl-mot">{gesteMot}</span>}</>
          : <><span className="gl-r haut">✕</span><span className="gl-r gauche"><Chevron vers="gauche" /></span><span className="gl-r droite"><Chevron vers="droite" /></span><span className="gl-r bas"><BuddiesIcon /></span></>}
        {nouveautes > 0 && <span className="nb-dot">{nouveautes}</span>}
      </button>) : <>
      <button className="toggle" aria-label={onFermer ? 'Fermer' : "Quitter l'appli"} data-help={onFermer ? 'Revenir à l’écran d’avant' : "Quitter l'appli"} {...lp('close')}
        onClick={fermer}>✕</button>
      <button className="toggle arrow" aria-label={niveau === 2 ? 'Ranger les icônes' : niveau === 1 ? 'Ajouter les mots' : 'Toutes les icônes'} data-help={help ? "Rien, icônes, icônes et mots" : "Appui : rien, icônes, icônes et mots · appui long : aide"}
        onPointerDown={() => { press.current.long = false; press.current.timer = setTimeout(() => { press.current.long = true; setHelp(true); }, 550); }}
        onPointerUp={() => { if (press.current.timer) clearTimeout(press.current.timer); }}
        onPointerLeave={() => { if (press.current.timer) clearTimeout(press.current.timer); }}
        onContextMenu={(e) => e.preventDefault()}
        onClick={() => { if (press.current.long) { press.current.long = false; return; } if (help) { setHelp(false); return; } choisirNiveau(((niveau + 1) % 3) as Niveau); }}>{niveau === 2 ? '◂' : '▸'}</button></>}
      {/* Rangée : seuls ✕ et la flèche ; la flèche fait glisser toutes les autres icônes d'un bloc (Seb, 26/11). */}
      <div ref={resteRef} className={`quick-reste${all ? ' ouverte' : ''}`} inert={!all}>
      {facon === 'rose' && soudures && !help && <>
        <span className={`gl-soudure haut${geste === 'haut' ? ' on' : ''}`} style={{ left: soudures.haut[0], top: soudures.haut[1] }}><Chevron vers="haut" /><b>✕</b>
          {geste === 'haut' && <span className="gl-mot">{gesteMot}</span>}</span>
        <span className={`gl-soudure bas${geste === 'bas' ? ' on' : ''}`} style={{ left: soudures.bas[0], top: soudures.bas[1] }}><BuddiesIcon /><Chevron vers="bas" />
          {nouveautes > 0 && <span className="nb-dot">{nouveautes}</span>}
          {geste === 'bas' && <span className="gl-mot">{gesteMot}</span>}</span>
        {/* Déplier : seulement tant qu'il reste une marche (les mots) ; vers le bord, rien (Seb). */}
        {niveau === 1 && <span className={`gl-soudure cote${geste === 'plus' ? ' on' : ''}`} style={{ left: soudures.cote[0], top: soudures.cote[1] }}><Chevron vers={iconesAGauche() ? 'droite' : 'gauche'} />
          {geste === 'plus' && gesteMot && <span className="gl-mot">{gesteMot}</span>}</span>}
      </>}
      {(tilted || help) && <button aria-label="Remettre la carte à plat, nord en haut" data-help="À plat, nord en haut" {...lp('compass')} onClick={onFlat}>🧭</button>}
      <button className={locating ? 'on' : ''} aria-label="Me localiser" data-help="Me localiser" {...lp('locate')}
        onClick={() => { void geo?.trigger(); setTimeout(() => setWatch(((geo as unknown as { _watchState?: WatchState })?._watchState) ?? 'OFF'), 50); }}><LocateIcon /><span className="mot">Ici</span></button>
      {/* 🔍 de nouveau visible sous ◎, même en colonne réduite (Seb, 25/11). */}
      <button aria-label="Rechercher un lieu" data-help="Chercher un lieu" {...lp('search')} onClick={onSearch}>🔍</button>
      {/* 📷 au-dessus de Partager (Seb, 3/12). */}
      <button disabled={!native} className="photo-bouton" aria-label="Prendre une photo" data-help="Prendre des photos sans quitter l'application" {...lp('photo')}
        onClick={() => { if (onPhoto) onPhoto(); else Photo.open().catch((e) => onToast(String((e as Error).message ?? e))); }}>
        <CameraIcon />{photosEnCours > 0 && <span className="photo-compte">{photosEnCours}</span>}</button>
      {/* Partager (Seb, 3/12, icône C) : une seule icône, allumée tant que la position ou la carte est partagée ; un toucher
          fait sortir Position et Carte à sa gauche. */}
      {(onPosition || onCarte) && <div className="pair" ref={partageRef}>
      <button className={`qb-partage${positionOn || carteOn ? ' on' : ''}${partage ? ' ouvert' : ''}`} aria-expanded={partage}
        aria-label={positionOn || carteOn ? 'Partager (en cours)' : 'Partager ma position ou ma carte'} data-help="Partager ma position ou ma carte"
        {...lp('partage')} onClick={() => { if (!help) setPairOpen(partage ? null : 'partage'); }}><PartageIcon /><span className="mot">Partages</span></button>
      {(partage || help) && <div className="sous">
      {onPosition && <button className={`qb-position${positionOn ? ' on' : ''}`} aria-pressed={!!positionOn}
        aria-label={positionOn ? 'Arrêter de partager ma position' : 'Partager ma position'} data-help="Signaler ma position à mes buddies"
        {...lp('position')} onClick={() => { setPairOpen(null); onPosition(); }}><PositionIcon on={!!positionOn} /><span className="mot">Position</span></button>}
      {onCarte && <button className={`qb-carte${carteOn ? ' on' : ''}`} aria-label={carteOn ? 'Arrêter de montrer ma carte' : 'Montrer ma carte'} data-help="Montrer interactivement ma carte à mes buddies"
        {...lp('carte')} onClick={() => { setPairOpen(null); onCarte(); }}><IconeSuisCarte /><span className="mot">Carte</span></button>}
      {onVoiture && <button className={`qb-voiture${voitureOn ? ' on' : ''}`} aria-pressed={!!voitureOn}
        aria-label={voitureOn ? 'Enlever ma voiture de la carte' : 'Garer ma voiture ici'} data-help="Ma voiture : un appui la gare là où tu es, un autre l'enlève"
        {...lp('voiture')} onClick={() => { setPairOpen(null); onVoiture(); }}><VoitureOndesIcon /><span className="mot">Voiture</span></button>}
      {onEpingle && <button className="qb-epingle" aria-label="Partager une épingle" data-help="Piquer une épingle avec un texte et la partager"
        {...lp('epingle')} onClick={() => { setPairOpen(null); onEpingle(); }}><EpingleOndesIcon /><span className="mot">Épingle</span></button>}
      </div>}
      </div>}
      <div className="pair" ref={pairRef}>
      {/* Batterie (Seb, 3/12) : toutes les économies de batterie ; un toucher fait sortir à sa gauche le mode avion,
          le mode poche et les réglages du suivi. Allumée si le mode avion ou le mode poche est en marche. */}
      <button className={`qb-batterie${airplane || pocket ? ' on' : ''}${pair ? ' ouvert' : ''}`} aria-expanded={pair} aria-label="Batterie : mode avion, mode poche, réglages du suivi"
        data-help="Économies de batterie : mode avion, mode poche, réglages du suivi" {...lp('batterie')}
        onClick={() => { if (!help) setPairOpen(pair ? null : 'avion'); }}><BatterieIcon /><span className="mot">Batterie</span></button>
      {/* Seb, 3/12 : les sous-menus commencent à côté du bouton puis descendent en colonne, avec leurs noms complets. */}
      {(pair || help) && <div className="sous">
      <button className={`etat ${airplane ? 'on' : 'off'}`} aria-pressed={airplane} aria-label="Mode avion (sans réseau, Wi-Fi ni Bluetooth)" data-help="Mode avion" {...lp('avion')}
        onClick={() => {
          if (!native) { onToast('Mode avion : seulement dans l’appli'); return; }
          onToast(airplane ? 'Désactive le mode avion' : 'Active le mode avion : ni réseau, ni Wi-Fi, ni Bluetooth. Le GPS continue.');
          void BatterySettings.open({ what: 'avion' });
        }}>✈<span className="mot">Avion</span></button>
      <button className={`etat ${pocket ? 'on' : 'off'}`} aria-pressed={pocket} disabled={!native} aria-label="Mode poche (écran noir quand le téléphone est vertical)" data-help="Mode poche (écran noir)" {...lp('poche')}
          onClick={() => {
            const on = !pocket;
            setPocket(on);
            void PocketMode.set({ on });
            onToast(on ? 'Mode poche activé : téléphone vertical 3 s = écran noir ; à plat ou 2 secousses pour rallumer' : 'Mode poche désactivé');
          }}>👖<span className="mot">Poche</span></button>
        {/* Pas d'aide pour les 4 réglages du suivi (Seb, 26/11) : cachés pendant l'aide. */}
        {!help && <>
        {/* Seb, 5/12 : plus d'entrée « Réglages du suivi », ses 3 réglages sortent tout de suite avec Avion et Poche ;
            en ski, pas d'« Écran aux carrefours » (ça n'y sert à rien). */}
        <>
          {activity !== 'ski' && <button className={`ring etat ${junctionWake ? 'on' : 'off'}`} aria-pressed={junctionWake} aria-label="Écran rallumé avant les carrefours pendant le suivi de trace" data-help="Écran aux carrefours" {...lp('carrefours')}
            onClick={() => {
              const on = !junctionWake;
              onJunctionWake(on);
              onToast(on ? 'Écran aux carrefours activé : pendant ▶ Commencer la trace, l’écran se rallume avant chaque carrefour et si tu quittes la trace'
                : 'Écran aux carrefours désactivé');
            }}><JunctionWakeIcon /><span className="mot">Écran aux carrefours</span></button>}
          <button className={`ring etat ${offVibrate ? 'on' : 'off'}`} aria-pressed={offVibrate} aria-label="Vibration quand je quitte la trace suivie" data-help="Vibration hors trace" {...lp('vibre')}
            onClick={() => {
              const on = !offVibrate;
              onOffVibrate(on);
              onToast(on ? 'Vibration hors trace activée : pendant ▶ Commencer la trace, le téléphone vibre si tu t’éloignes de plus de 50 m'
                : 'Vibration hors trace désactivée');
            }}><OffTrackVibrateIcon /><span className="mot">Vibration hors trace</span></button>
          <button className={`ring etat ${dtOn ? 'on' : 'off'}`} aria-pressed={dtOn} aria-label="Double tap : éteindre et rallumer l'écran pendant une trace" data-help="Double tap" {...lp('doubletap')}
            onClick={() => {
              const on = !dtOn;
              setDtOn(on); setDoubleTapEnabled(on);
              if (on) setDtBubble(true); else onToast('Double tap désactivé : il zoome la carte, même pendant une trace');
            }}><DoubleTapIcon /><span className="mot">Double tap</span></button>
        </>
        </>}
      </div>}
      </div>
      <div className="ligne">
        {/* Seb, 3/12 : Tracer ne se voit que la colonne totalement dépliée (avec les mots), sous Calques ;
            Tracer reste là pendant une trace commencée. Calques ouvert : sa ligne prend la place. */}
        <div className={`pair calques${relief ? ' ouverte' : ''}`} ref={reliefRef}>
        {/* Calques (Seb, 26/11) : ouvre ou referme la ligne des calques ; chacun s'allume à part, on peut les mélanger. */}
        {/* Aide : une seule bulle pour tous les calques (Seb, 26/11). */}
        <button className="aide-long" aria-label="Calques de la carte" data-help="Calques : pentes, vue 3D, ombres, forêts, zones drones, hors ligne, fond de carte, sommets" {...lp('layers')}
          onClick={() => { if (!help) setPairOpen(relief ? null : 'relief'); }}><LayersIcon /><span className="mot">Calques</span></button>
        {/* Seb, 5/12 : un calque touché, le sous-menu se referme (« on ne veut plus les voir après ») ; pas après un appui long (documentation). */}
        {relief && !help && <div className="sous" onClick={() => { if (!tipPress.current.long) setPairOpen(null); }}>
        {traceState === 'none' && <button disabled={!onDraw} aria-label="Tracer un parcours au doigt" data-help="Trace : tracer au doigt, suivi et vidéo 3D" {...lp('draw')}
          onClick={() => { setPairOpen(null); onDraw?.(); }}><TracesIcon /><span className="mot">Traces</span></button>}
        <button className={pays ? 'gris' : slopes ? 'on' : ''} aria-label="Pentes" data-help="Pentes" {...lp('slopes')} onClick={() => (pays ? franceSeule('Pentes') : onSlopes(!slopes))}><SlopeIcon /><span className="mot">Pentes</span></button>
        <button className={tilted ? 'on' : ''} aria-label="Vue 3D du relief" data-help="Vue 3D" {...lp('view3d')} onClick={() => (tilted ? onFlat() : onTilt3d())}><View3dIcon /><span className="mot">Vue 3D</span></button>
        <button className={shade ? 'on' : ''} aria-label="Ombres du relief" data-help="Ombres" {...lp('shade')} onClick={() => onShade(!shade)}><OmbresIcon /><span className="mot">Ombres</span></button>
        <button className={pays ? 'gris' : soleil ? 'on' : ''} aria-label="Ensoleillement, mois par mois" data-help="Ensoleillement" {...lp('soleil')} onClick={() => (pays ? franceSeule('Ensoleillement') : onSoleil(!soleil))}><SoleilIcon /><span className="mot">Ensoleillement</span></button>
        <button className={offline ? 'on' : ''} aria-label="Hors ligne : ce qui est gardé sur le téléphone" data-help="Hors ligne" {...lp('offline')}
          onClick={() => onOffline(!offline)}><OfflineLayerIcon /><span className="mot">Hors ligne</span></button>
        {/* 🗺 avec ⛰ : tout ce qui touche à la vue de la carte au même endroit (Seb, 24/11). */}
        {/* Version Play Store sans SCAN 25 : Plan IGN seul, rien à choisir. */}
        {(fonds.length > 1 || pays) && <button aria-label="Changer de fond de carte" data-help="Fond de carte" {...lp('layer')}
          onClick={() => (pays ? onToast(`Fond de carte ici : ${pays}`) : onBaseLayer())}>🗺<span className="mot">Fond de carte</span></button>}
        <button className={pays ? 'gris' : forests ? 'on' : ''} aria-label="Forêts" data-help="Forêts" {...lp('forests')} onClick={() => (pays ? franceSeule('Forêts') : onForests())}>🌲<span className="mot">Forêts</span></button>
        <button className={pays ? 'gris' : drones ? 'on' : ''} aria-label="Zones drones" data-help="Zones drones · appui long : légende" {...lp('drones')}
          onClick={() => {
            if (pays) { franceSeule('Zones drones'); return; }
            onDrones(!drones);
            if (!drones) onToast('Drones : rouge = interdit, orange = hauteur limitée, sans couleur = 120 m max. Appui long : légende');
          }}><DroneIcon /><span className="mot">Zones drones</span></button>
        {onSommets && <button aria-label="Nommer les sommets dans la caméra" data-help="Sommets : la caméra nomme les sommets que tu vois" {...lp('sommets')}
          onClick={() => { setPairOpen(null); onSommets(); }}><SommetsIcon /><span className="mot">Sommets</span></button>}
        </div>}
        </div>
        {/* Seb, 4/12 : Traces est le premier sous-menu de Calques ; il reste dans la colonne pendant une trace commencée. */}
        {(traceState !== 'none' || help) && <>
          <button className="qb-apparait" disabled={!onDraw} aria-label="Tracer un parcours au doigt" data-help="Trace : tracer au doigt, suivi et vidéo 3D" {...lp('draw')} onClick={onDraw}><TracesIcon /><span className="mot">Traces</span>
            {traceState !== 'none' && <span className={`pencil-badge ${traceState}`} aria-label={traceState === 'run' ? 'Trace en cours' : 'Trace en pause'}>{traceState === 'run' ? '▶' : '⏸'}</span>}</button>
        </>}
      </div>
      <div className="ligne">
        {/* Activité : toucher ouvre les sorties ⛷ ou les itinéraires ; glisser dessus : ⛷ 🚵 🚴 🚲 🥾 au choix (Seb, 5/12). */}
        <button aria-label={`${ACTIVITY_LABEL[activity]} (glisser : changer d'activité)`}
          className={`aide-long qb-activite${VELO_MOT[activity] ? ' velo-col' : ''}`} style={pick?.sur ? { visibility: 'hidden' } : undefined} data-help="Choix de l'activité (ski, VTT, randonnée, vélo de route, gravel) : recherche collaborative de sorties (traces, topos)" {...lp('activite')}
          onClick={() => { setPairOpen(null); if (activity === 'ski') onSkiText(); else onTopos(); }}>{activiteIcone(activity)}<span className="mot">{ACTIVITY_MOT[activity]}</span></button>
        {/* Seb, 3/12 : Météo sous l'activité, seulement la colonne totalement dépliée (ou la météo allumée) ;
            elle laisse sa place aux activités pendant leur choix. */}
        {/* Seb, 4/12 : Météo toujours visible sous l'activité. */}
        {/* Seb, 6/12 : la météo reste pendant le choix d'activité (sur une seule ligne, il ne passe plus dessous) : sinon la
            colonne, centrée, bougeait sous le choix et il recouvrait Calques. */}
        <>
          <div className="pair qb-apparait" ref={meteoRef}>
          <button className={weather ? 'on' : ''} aria-label={meteo ? 'Météo sur la carte' : 'Météo et météo montagne'} data-help="Météo · appui long : Météo-France"
            onPointerDown={() => { wx.current.long = false; wx.current.timer = setTimeout(() => { wx.current.long = true; openWeather(false); }, 550); }}
            onPointerUp={() => { if (wx.current.timer) clearTimeout(wx.current.timer); }}
            onPointerLeave={() => { if (wx.current.timer) clearTimeout(wx.current.timer); }}
            onContextMenu={(e) => e.preventDefault()}
            onClick={() => {
              if (wx.current.long) { wx.current.long = false; return; }
              // 1er appui : la météo s'affiche et 🏔 apparaît à gauche (demande de Seb) ; ensuite 🌦 l'allume ou l'éteint.
              if (!meteo && !help) { setPairOpen('meteo'); if (!weather) onWeather(true); return; }
              onWeather(!weather);
            }}>🌦<span className="mot">Météo</span></button>
          {(meteo || help) && <button aria-label="Météo montagne" data-help="Météo montagne" {...lp('weatherMountain')} onClick={() => openWeather(true)}>🏔</button>}
          </div>
        </>
      </div>
      {/* Buddies tout en bas de la colonne, après la météo : c'est le bouton important (Seb, 26/11). */}
      {/* Avec le joystick, Buddies est en bas du joystick (Seb, 30/11) : un déplacement, pas une copie. */}
      {facon === 'fleche' && <button aria-label="Buddies" data-help="Mes « buddies »" {...lp('groups')} onClick={onBuddies}><BuddiesIcon /><span className="mot">Buddies</span>
        {nouveautes > 0 && <span className="nb-dot">{nouveautes}</span>}</button>}
      </div>
    </div>
    {niveau === 0 && !help && <button className="languette" aria-label="Sortir les icônes" data-help="Tirer pour sortir les icônes"
      onPointerDown={(e) => { languette.current = { id: e.pointerId, x: e.clientX }; try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignoré */ } }}
      onPointerMove={(e) => { const l = languette.current; if (l && l.id === e.pointerId && Math.abs(e.clientX - l.x) > 30) sortir(); }}
      onPointerCancel={() => { languette.current = null; }}
      onClick={() => { if (languette.current) sortir(); }}><span><i /><i /></span></button>}
    </>
  );
}
