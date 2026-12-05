import * as maplibregl from 'maplibre-gl';
import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { Device } from '@capacitor/device';
import { Preferences } from '@capacitor/preferences';
import type { Map as MlMap } from 'maplibre-gl';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BASE_MODES, type Bbox, DEFAULT_SCAN_KEY, fondsPermis, PLAY, LAYERS, OFFLINE_MAX_ZOOM, OFFLINE_MIN_ZOOM, offlinePlan, wmtsTileUrl, type BaseMode } from './config';
import { decideSettings, sameSettings } from './gps/adaptive';
import { EcoLocation } from './gps/ecoLocation';
import { filterForMode } from './gps/filter';
import { defaultSource, ReplaySource, type LocationSource } from './gps/sources';
import type { GpsFix, GpsMode, GpsSettings } from './gps/types';
import { COUNTRY_MAP_FROM, MapView } from './MapView';
import { paysCarte } from './paysCarte';
import { QuickButtons } from './QuickButtons';
import { HorsIcones } from './HorsIcones';
import { ScaleBar } from './map/ScaleBar';
import { TravelPanel } from './TravelPanel';
import { Expenses } from './Expenses';
import { Account, ChoisirPseudo, ecouterCompte, suppressionDemandee } from './Account';
import { appliquerIcones, appliquerNiveau, faconParDefaut } from './doigt';
import { captureEcran, ecouterCaptureSysteme, ecouterTroisDoigts, ecouterVolumes } from './signaler';
import { envoyerAuServeur, noter } from './buddies/journal';
import { API_URL } from './compte/auth';
import { connecte } from './compte/auth';
import { BandeauSortie, Buddies, ecouterBuddies, PartagePanel, useBuddies, type CarteBuddies, type DepartBuddies } from './buddies/Buddies';
import { PointSurCarte } from './buddies/Messages';
import { EpinglesPartageesSurCarte, GarerVoiture, PoserEpingle } from './buddies/EpinglePartagee';
import { basculerPosition, basculerVoiture, BuddiesVisiblesSurCarte, PositionIcon, PositionsBuddiesSurCarte, useEpingle, VoituresSurCarte } from './buddies/Positions';
import { BarreAppel, DoigtsSurCarte, EcranSonnerie, PropositionCarteAppli, useAppel, useSonnerie } from './buddies/Appel';
import { CarteSuivie, envoyerTrait, ID_PROFIL } from './buddies/CarteSuivie';
import type { MenuTrace } from './buddies/appel';
import { AvantAppel } from './buddies/AvantAppel';
import { appelEnCours, montrer, montrerMaCarte, montrerMaCarteDesQue, raccrocher, reprendreMaCarte, retenirAppelsImposes, suivreUneCarte } from './buddies/appel';
import { AppelerQui } from './buddies/AppelerQui';
import { envoyerJournal } from './buddies/journalEnvoi';
import { partagerMaCarteAvec } from './buddies/Buddies';
import { IconeSuisCarte } from './buddies/IconeSuisCarte';
import { EcranSuivi } from './buddies/EcranSuivi';
import { noterEcran, useEcranRecu } from './buddies/ecranMontre';
import { appliquer as groupesBuddies, aujourdhui, lire as lireBuddies, maVoiture, mesEpingles, nouveautes, ouvrirSupport, partagerTrace, vue as vueBuddies, type Sortie, type TraceBuddy } from './buddies/store';
import { AssocierPanel } from './buddies/Associer';
import { jourIso, meteoblueUrl, setJourSortie } from './weather/liensCourse';
import { MeteoIcon, ouvrirDansAppli } from './LiensCourse';
import { appareilLisible } from './buddies/appareil';
import { nomLien, noterOuvert } from './buddies/recents';
import { useNotifMessages, useNotifsAExpliquer, type ConversationNotif } from './buddies/notifs';
import { LodgingPanel, type Lodging, type PlacedLodging } from './Lodging';
import { LodgingsOnMap } from './LodgingMap';
import { chercherHebergements } from './refuges';
import type { NatureRefuge } from './search';
import { SkiPanel } from './SkiPanel';
import { SkiTextPanel } from './SkiTextPanel';
import { rowOf, topoBounds, topoRowOf, type Outing, type OutingRow, type TopoRow, type TopoSheet } from './ski/skitour';
import type { SkiMode } from './SkiTabs';
import { TopoTextPanel } from './TopoTextPanel';
import { TopoMapPanel } from './TopoMapPanel';
import { Conditions } from './Conditions';
import type { CarRoute } from './travel/travel';
import type { GeolocateControl } from 'maplibre-gl';
import { runCameraBench, type CameraBenchResult } from './cameraBench';
import { bench, metrics } from './metrics';
import { checkLayer } from './tiles/capabilities';
import { downloadTiles, getTileStore, type DownloadProgress } from './tiles/offlineStore';
import { registerIgnProtocol } from './tiles/protocol';
import { registerReliefProtocol } from './shade/terrain';
import { MOIS, moisDuJour, registerSoleilProtocol, SOLEIL_MAX_ZOOM, soleilLayer, soleilUrl, type Mesure } from './shade/soleil';
import { SoleilLegend } from './SoleilLegend';
import { registerSwissProtocol, SWISS_LAYER, swissPart, swissTileUrl, swissTiles } from './suisse/swisstopo';
import { registerSpainProtocol, SPAIN_LAYER, spainPart, spainTileUrl, spainTiles } from './espagne/ignEspana';
import { registerItalyProtocol } from './italie/osmTopo';
import { registerAustriaProtocol } from './autriche/osmTopo';
import { registerGermanyProtocol } from './allemagne/osmTopo';
import { registerBavariaProtocol } from './baviere/dtk';
import { CORRIDOR_M, lineBbox, tilesForBbox, tilesForCorridor, type TileCoord } from './tiles/tileMath';
import { parseGpx, type TrackPoint } from './track/gpx';
import { SearchBar } from './SearchBar';
import { clearPlaceNames, savePlaceNames } from './places/placeNames';
import { coverageGeoJson, offlineVeil, ownedSquares, squareBbox, squareTileKeys, traceCoverage } from './tiles/coverage';
import { PhoneSpacePanel } from './offline/PhoneSpacePanel';
import { TraceOfflineBadge } from './offline/TraceOfflineBadge';
import { reportPhoneDaily } from './offline/phoneSpace';
import { suivreSauvegardeTraces } from './trails/traceBackup';
import { suivreOuvertures } from './compte/ouverture';
import { Restauration } from './compte/Restauration';
import { clearDroneZones, localDroneZones, saveDroneZones } from './drones/droneZones';
import { saveGpxFile, TrackRecorder } from './track/recorder';
import { FrameOverlay } from './FrameOverlay';
import { DrawOverlay } from './DrawOverlay';
import { TraceList, TraceMenu } from './TraceMenu';
import { defaultTraceName, deleteTrace, importTraces, listTraces, readLien, readPins, renameTrace, saveTrace, traceLine, updateTrace, TRACES_CHANGED, type SavedTrace } from './trails/savedTraces';
import { TraceEdit } from './TraceEdit';
import { PinLayer } from './PinLayer';
import { BandeauATrier, PointsPhotos, TriPhotos } from './TriPhotos';
import { envoyerNote, garderNote, NoterParcours } from './trails/NoterParcours';
import { SommetsCamera } from './sommets/SommetsCamera';
import { photosDeLaTrace } from './trails/photosPrises';
import { aTrier, deLaTrace, faconPhoto, jourDeLaTrace, lirePhotos, oublierTrace, PHOTOS_TRACE_CHANGED, rattacher, type PhotoTrace } from './trails/photosTrace';
import { SelectBox, type Prise } from './SelectBox';
import { cutSpurs, trimStrayEnds, type Pin } from './trails/edit';
import { removeTraceFile, shareTrace, writeTraceFile } from './trails/traceShare';
import { Profile, WayLegend } from './Profile';
import { buildProfile, nearestD, pointAt, slopeLabels } from './trails/profile';
import { drawnTrail, isMine, nextMine, bikeHours, lineLengthM, routeOnPaths, walkingHours, waypoints } from './trails/route';
import { parseTraceFile } from './trails/traceFile';
import { onTraceFileOpened, pickTraceFiles, pickTraceFolder } from './trails/pickFile';
import { navState, OFF_TRACK_M } from './trails/navigation';
import { loadShown, saveShown } from './trails/shownTraces';
import { junctionAlongs, junctionsFor, lineKey, nextJunctionM, prefetchWays, wayRunsFor } from './trails/junctions';
import { wayRunLines, type WayRun } from './trails/wayTypes';
import { ACTIVITY_ICON, isBike, loadActivity, saveActivity, type Activity } from './activity';
import { C2cPanel, isCovered, C2cTopo, IconeLien } from './C2cPanel';
import { legende, loadCaches, montre, saveCaches, seuilsKm } from './topos/couleurs';
import { byDistance, C2C_MAP_LINES, fetchLines, fetchSheet, type Bike, type C2cActivity, type C2cRoute } from './topos/c2c';
import { EVENEMENT_ITINERAIRE } from './topos/itineraireBud';
import { fetchOtherSheet, srcLabel } from './topos/sources';
import { komootLink } from './topos/balises';
import { cleItineraire, FenetreNote } from './topos/NotesItineraire';
import { DOUBLE_TAP_CHANGE, doubleTapEnabled, eteindreEcran, offTrackVibrateEnabled, setOffTrackVibrateEnabled, setTraceWakeEnabled, startTraceWake, stopTraceWake, traceWakeAvailable, traceWakeEnabled } from './trails/traceWake';
import { NavBar } from './NavBar';
import { PhotosRecues } from './buddies/PhotosRecues';
import type { LonLat } from './trails/osmTrails';
import { Versions } from './Versions';
import { Usage } from './Usage';
import { ShadeFilm } from './ShadeFilm';
import { SlopeLegend } from './SlopeLegend';
import { BarresBas } from './BarresBas';
import { Survol } from './Survol';
import { WeatherLayer } from './WeatherLayer';
import { MNT_LAYER, mntTileUrl, mntTilesForZone } from './shade/dem';
import { inFullFrance, inIgnZone } from './relief/france';
import { SWISS_DEM_LAYER, swissDemTilesFor, swissDemUrl } from './relief/suisse';
import { WORLD_DEM_LAYER, worldDemUrl } from './relief/monde';
import { BatteryShortcuts } from './BatteryShortcuts';
import { elevate, trailToGpx, type ElevatedTrail } from './trails/elevation';
import { costLine, fetchWebHikes, hikeDetail, IA_MOT_DE_PASSE_INTEGRE, type WebHike } from './trails/webHikes';
import { fetchTrails, MAX_ZONE_DEG, OSM_ATTRIBUTION, zoneTooBig, type Trail } from './trails/osmTrails';
import { BDFORET_ATTRIBUTION, fetchForests, forestZoneTooBig, formatHa, groupByEssence, MAX_FOREST_DEG, type Forest } from './forests/bdForet';
import { computeStats, formatDuration, formatKm } from './track/stats';
import { useSheet } from './useSheet';
import { useMiseAJour } from './miseAJour';
import Accueil, { accueilAOuvrir, FenetreActus } from './Accueil';
import { actusGardees, chargerActus } from './actus';

type Tab = 'sortie' | 'randos' | 'forets' | 'horsligne' | 'mesures' | 'versions' | 'usage';
type SourceKind = 'gps' | 'sim10' | 'sim60';

const prefs = { apiKey: DEFAULT_SCAN_KEY, cacheViewed: true };
registerIgnProtocol({ getApiKey: () => prefs.apiKey, cacheViewedTiles: () => prefs.cacheViewed });
registerReliefProtocol();
registerSoleilProtocol();
registerSwissProtocol({ cacheViewedTiles: () => prefs.cacheViewed });
registerSpainProtocol({ cacheViewedTiles: () => prefs.cacheViewed });
registerItalyProtocol();
registerAustriaProtocol();
registerGermanyProtocol();
registerBavariaProtocol();

/** En dessous (vue de loin, échelle au-delà d'environ 500 m), l'étiquette du lieu se replie en losange sur le point. */
const ZOOM_LIEU_REPLIE = 12.5;
/** Flèche de navigation (losange avec une flèche qui tourne) : « y aller ». */
const LOSANGE_Y_ALLER = (
  <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 2.5 21.5 12 12 21.5 2.5 12z" /><path d="M9 15v-3.5h6M12.5 9 15 11.5 12.5 14" /></svg>
);

/** Ouvre Google Maps (appli si installée) en itinéraire voiture vers le point. */
function openDirections(lat: number, lon: number) {
  const url = `https://www.google.com/maps/dir/?api=1&destination=${lat.toFixed(6)},${lon.toFixed(6)}&travelmode=driving`;
  // Dans l'appli, Capacitor confie les liens externes à Android, qui ouvre Google Maps.
  if (Capacitor.isNativePlatform()) window.location.href = url; else window.open(url, '_blank');
}

/** Ouvre une page web dans le navigateur du téléphone (pas dans l'appli). */
function openLink(url: string) {
  if (Capacitor.isNativePlatform()) window.location.href = url; else window.open(url, '_blank', 'noopener');
}

/** Au-delà, le téléchargement serait long et lourd : on demande de zoomer (même limite côté Kotlin). */
const MAX_ZONE_TILES = 6000;
/** Taille moyenne d'une tuile IGN 256 px (JPEG SCAN 25 / PNG Plan IGN), pour l'estimation avant téléchargement. */
const TILE_BYTES_ESTIMATE = 25_000;
/** Zoom de la carte après « C'est parti » à la 1re ouverture : vue de haut, toute la France ou presque (Seb, 27/11). */
const VUE_DE_HAUT = 6;

function formatMo(bytes: number) { return `${(bytes / 1e6).toFixed(1).replace('.', ',')} Mo`; }

export function App() {
  const [tab, setTab] = useState<Tab>('sortie');
  // Menu du bas réglé par la poignée (useSheet) : réduit = fermé ; l'appli démarre menu fermé.
  const sheet = useSheet('menu', { depart: 0, masque: false });
  const open = sheet.cran > 0;
  const setOpen = (v: boolean) => { if (v) setBandeau(true); sheet.setCran((c) => (!v ? 0 : c === 0 ? 1 : c)); };
  const [baseLayer, setBaseLayer] = useState<BaseMode>(PLAY ? 'planign' : 'auto');
  const [showSlopes, setShowSlopes] = useState(false);
  /** Légende des pentes masquée par sa croix ; revient au prochain allumage de Pentes (Seb, 5/12). */
  const [legendePentes, setLegendePentes] = useState(true);
  const [showDrones, setShowDrones] = useState(false);
  /** Calque « Hors ligne » (Seb, 26/11) : voile sur ce qui n'est pas gardé, traces gardées en vert, place prise en bas. */
  const [showOffline, setShowOffline] = useState(false);
  /** Tuiles gardées (« z/x/y ») de chaque fond, pour les carrés du calque. */
  const [tileKeys, setTileKeys] = useState<{ scan: string[]; plan: string[] }>({ scan: [], plan: [] });
  /** Carrés ou traces effacés depuis le rectangle, cachés pendant les 6 s où l'on peut encore annuler. */
  const [hiddenSq, setHiddenSq] = useState<Set<string>>(new Set());
  const [hiddenTr, setHiddenTr] = useState<Set<number>>(new Set());
  const [savedAll, setSavedAll] = useState<SavedTrace[]>([]);
  // Stockage téléphone ouvert en haut (compteur de la consigne ou du sélectionneur de tuiles).
  const [placeOuverte, setPlaceOuverte] = useState(false);
  const toggleOffline = (on: boolean) => {
    setShowOffline(on);
    if (!on) return;
    setPlaceOuverte(false);
    void refreshStored();
  };
  // Place prise sur ce téléphone, envoyée au serveur une fois par jour (le Super User la voit pour chacun), 30 s après le lancement.
  useEffect(() => { const t = setTimeout(() => void reportPhoneDaily().catch(() => {}), 30_000); return () => clearTimeout(t); }, []);
  // Ouvertures de l'appli, vues par le Super User dans son onglet Utilisateurs (Seb, 27/11).
  useEffect(() => suivreOuvertures(), []);
  // 💾 Mes traces aussi sur le serveur : retrouvées après une réinstallation (Seb, 27/11).
  useEffect(() => suivreSauvegardeTraces(), []);
  // Mes traces lues à l'allumage du calque, puis à chaque changement (plus besoin de l'éteindre et le rallumer).
  useEffect(() => {
    if (!showOffline) return;
    const load = () => void listTraces().then(setSavedAll);
    load();
    window.addEventListener(TRACES_CHANGED, load);
    return () => window.removeEventListener(TRACES_CHANGED, load);
  }, [showOffline]);
  const owned = useMemo(() => {
    if (!showOffline) return new Set<string>();
    return new Set([...ownedSquares([...tileKeys.scan, ...tileKeys.plan])].filter((p) => !hiddenSq.has(p)));
  }, [showOffline, tileKeys, hiddenSq]);
  // Pastille hors ligne des traces (Seb, 03/12) : toutes les tuiles téléchargées, calque allumé ou non.
  const tilesHave = useMemo(() => new Set([...tileKeys.scan, ...tileKeys.plan]), [tileKeys]);
  const ownedAll = useMemo(() => ownedSquares(tilesHave), [tilesHave]);
  const offlineLayer = useMemo(() => {
    if (!showOffline) return null;
    const scan = ownedSquares(tileKeys.scan);
    return { ...offlineVeil(owned, new Set([...owned].filter((p) => !scan.has(p)))),
      traces: { type: 'FeatureCollection', features: savedAll.filter((t) => !hiddenTr.has(t.id))
        .map((t) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: t.line } })) } as GeoJSON.FeatureCollection };
  }, [showOffline, tileKeys, owned, savedAll, hiddenTr]);
  /** Octets des tuiles (zooms 14 à 16, SCAN 25 et Plan IGN) de ces carrés. */
  const squaresBytes = async (sq: Iterable<string>) => {
    const stores = await Promise.all([getTileStore(LAYERS.scan25), getTileStore(LAYERS.planign), getTileStore(SWISS_LAYER), getTileStore(SPAIN_LAYER)]);
    let n = 0;
    for (const p of sq) for (const k of squareTileKeys(p)) for (const st of stores) n += st.size(k);
    return n;
  };
  const [ownedBytes, setOwnedBytes] = useState(0);
  useEffect(() => { if (showOffline) void squaresBytes(owned).then(setOwnedBytes); }, [owned, showOffline]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Efface plus tard (6 s pour annuler, comme le rectangle des traces) ; rend de quoi annuler. */
  const plusTard = (cacher: () => void, montrer: () => void, effacer: () => Promise<void>) => {
    cacher();
    const t = setTimeout(() => { void effacer().finally(montrer); }, 6500);
    return () => { clearTimeout(t); montrer(); };
  };
  const deleteSquares = (sq: string[]) => plusTard(
    () => setHiddenSq((h) => new Set([...h, ...sq])),
    () => setHiddenSq((h) => new Set([...h].filter((p) => !sq.includes(p)))),
    async () => {
      const keys = sq.flatMap(squareTileKeys);
      for (const l of [LAYERS.scan25, LAYERS.planign, SWISS_LAYER, SPAIN_LAYER]) await (await getTileStore(l)).remove(keys);
      await refreshStored();
    });
  const deleteSaved = (ids: number[]) => plusTard(
    () => setHiddenTr((h) => new Set([...h, ...ids])),
    () => setHiddenTr((h) => new Set([...h].filter((i) => !ids.includes(i)))),
    async () => { for (const id of ids) await deleteTrace(id); });
  /** « Télécharger les tuiles » du rectangle : tout (Plan IGN de loin, SCAN 25 de près, relief), pour qu'elles soient vertes. */
  async function downloadSquares(sq: string[]) {
    if (!sq.length) return;
    const bbs = sq.map(squareBbox);
    const bbox: Bbox = [Math.min(...bbs.map((b) => b[0])), Math.min(...bbs.map((b) => b[1])), Math.max(...bbs.map((b) => b[2])), Math.max(...bbs.map((b) => b[3]))];
    const tilesFor = (a: number, b: number) => {
      const seen = new Map<string, TileCoord>();
      for (const bb of bbs) for (const t of tilesForBbox(bb, a, b)) seen.set(`${t.z}/${t.x}/${t.y}`, t);
      return [...seen.values()];
    };
    const steps = offlineSteps(tilesFor, bbox, fonds.includes('auto') ? 'auto' : 'planign');
    const total = steps.slice(0, -1).reduce((n, st) => n + st.tiles.length, 0);
    if (total > MAX_ZONE_TILES) { setToast(`Trop de tuiles d'un coup (${sq.length}) : fais un rectangle plus petit.`); return; }
    setToast(`Téléchargement de ${sq.length} tuile${sq.length > 1 ? 's' : ''}…`);
    const r = await runDownload(steps);
    if (!r.aborted) { await savePlaceNames(bbox).catch(() => 0); await saveDrones(bbox); }
    setToast(r.failed ? `Téléchargé, mais ${r.failed} morceaux ont échoué (réseau ?)` : `${sq.length} tuile${sq.length > 1 ? 's' : ''} téléchargée${sq.length > 1 ? 's' : ''}`);
  }
  /** Carrés déjà gardés sur le téléphone, montrés en vert pendant « Hors ligne » (et son rectangle). */
  const [cover, setCover] = useState<GeoJSON.FeatureCollection | null>(null);
  const [droneZones, setDroneZones] = useState<GeoJSON.FeatureCollection>({ type: 'FeatureCollection', features: [] });
  useEffect(() => { void localDroneZones().then(setDroneZones).catch(() => {}); }, []);
  /** Zones drones du rectangle, gardées pour les voir sans réseau (rien à faire si elles sont déjà là). */
  const saveDrones = (b: Bbox) => saveDroneZones(b).then(async (n) => { if (n) setDroneZones(await localDroneZones()); }).catch(() => {});
  /** Film des ombres du relief (8 h → midi). */
  const [showShade, setShowShade] = useState(false);
  // Carte Soleil (Seb, 5/12) : chaque allumage part du mois en cours ; énergie ou durée, gardé d'une fois à l'autre.
  const [showSoleil, setShowSoleilBrut] = useState(false);
  const [moisSoleil, setMoisSoleil] = useState(moisDuJour);
  const setShowSoleil = (on: boolean) => { setShowSoleilBrut(on); if (on) setMoisSoleil(moisDuJour()); };
  const [mesureSoleil, setMesureBrute] = useState<Mesure>(() => {
    try { if (localStorage.getItem('soleil:mesure') === 'duree') return 'duree'; } catch { /* ignoré */ }
    return 'energie';
  });
  const setMesureSoleil = (v: Mesure) => { setMesureBrute(v); try { localStorage.setItem('soleil:mesure', v); } catch { /* ignoré */ } };
  // 🌦 Météo posée sur la carte (Météo-France via Open-Meteo).
  const [showWeather, setShowWeather] = useState(false);
  const [searching, setSearching] = useState(false);
  // Menu Voyage : panneau ouvert, itinéraires trouvés et celui choisi.
  const [travel, setTravel] = useState(false);
  const [expenses, setExpenses] = useState(false);
  /** 👥 Mon compte (connexion Logto, marche hors ligne une fois connecté). */
  // Tant qu'on n'est pas connecté, l'écran de connexion s'ouvre au lancement (« Plus tard » le ferme) : demande de Seb.
  const [account, setAccount] = useState(() => !connecte() || suppressionDemandee());
  // « Je récupère tes affaires » attend que l'écran de connexion et le panneau d'accueil soient fermés (Seb, 27/11).
  const [accueilOuvert, setAccueilOuvert] = useState(accueilAOuvrir);
  // 📰 Texte d'accueil et actus du Super User (Seb, 30/11) : les derniers connus, puis ceux du serveur.
  const [actus, setActus] = useState(actusGardees);
  useEffect(() => { void chargerActus().then(setActus); }, []);
  /** 👥 Buddies (spec/buddies.md) : copie locale, marche hors ligne. */
  const [buddies, setBuddies] = useState(false);
  /** ‹ depuis la carte d'une sortie : on revient sur son groupe. */
  const [buddiesDepart, setBuddiesDepart] = useState<DepartBuddies | undefined>();
  /** Une sortie ouverte sur la carte (écran 4). */
  const [carteSortie, setCarteSortie] = useState<{ sortie: Sortie; traces: TraceBuddy[]; parler?: boolean } | null>(null);
  /** ✕ (de la carte ou de la sortie) : retour au Buddy Group de la sortie ouverte sur la carte (Seb, 26/11). */
  // Fiches de course : la météo et le bulletin avalanche prennent le jour de cette sortie.
  // Sortie déjà commencée : aujourd'hui ; sortie passée : rien (le jour est demandé).
  useEffect(() => {
    const x = carteSortie?.sortie, auj = aujourdhui();
    setJourSortie(x && x.fin.slice(0, 10) >= auj ? { jour: x.debut.slice(0, 10) < auj ? auj : x.debut.slice(0, 10), nom: x.nom } : null);
  }, [carteSortie]);
  const retourSortie = () => { if (carteSortie) setBuddiesDepart(carteSortie.sortie.groupe); setCarteSortie(null); setBuddies(true); };
  // 📍 Le point d'un message d'un groupe (« Julie est ici »), montré sur la carte.
  const [pointBuddy, setPointBuddy] = useState<(CarteBuddies['point'] & { cache?: number }) | null>(null);
  const [positionsBuddy, setPositionsBuddy] = useState<string | null>(null);
  /** Panneau de partage d'une trace (écran 22). */
  const [partage, setPartage] = useState<{ nom: string; ligne: [number, number][]; ailleurs: () => void; hebergement?: Lodging } | null>(null);
  const buddiesEtat = useBuddies();
  // Ma position partagée (Seb, 27/11, maquette A de maquettes/position-partagee) : des ondes autour de mon point bleu.
  useEffect(() => {
    const voir = () => document.body.classList.toggle('position-partagee', mesEpingles(buddiesEtat).length > 0);
    voir();
    const t = setInterval(voir, 60_000);
    return () => clearInterval(t);
  }, [buddiesEtat]);
  // Fonds de carte permis : tous, sauf dans la version Play sans SCAN 25 débloqué (spec/play-store.md).
  const fonds = fondsPermis(!!buddiesEtat.scan25);
  useEffect(() => { if (!fonds.includes(baseLayer)) setBaseLayer('planign'); }, [fonds, baseLayer]);
  const [lodging, setLodging] = useState(false);
  const [lodgingPins, setLodgingPins] = useState<PlacedLodging[]>([]);
  /** Loupe 🔍 « refuge », « gîte », « auberge », « hébergement »… (+ lieu) : sur la carte, comme les hébergements trouvés. */
  async function chercherRefuges(d: { nature: NatureRefuge; lieu: string }) {
    if (!map) return;
    setToast('Je cherche les hébergements…');
    try {
      const l = await chercherHebergements(d, { lon: map.getCenter().lng, lat: map.getCenter().lat }, [IA_MOT_DE_PASSE_INTEGRE, iaPassword].filter(Boolean).join('\n'));
      if (!l.length) { setToast('Rien trouvé à moins de 10 km'); return; }
      setLodging(false); setLodgingPins(l); setToast('');
    } catch (e) { setToast(`Recherche impossible : ${e instanceof TypeError ? 'pas de réseau' : (e as Error).message}`); }
  }
  const proposerHebergementTrouve = (h: Lodging) => setPartage({ nom: h.nom, ligne: [], hebergement: h,
    ailleurs: () => void (navigator.share?.({ title: h.nom, text: [h.nom, h.adresse, h.url].filter(Boolean).join('\n') }) ?? Promise.resolve()).catch(() => undefined) });
  // ⛷ Sorties skitour.fr : zone encadrée, sorties trouvées, celle choisie.
  // ⛷🗺 : sorties de l'écran affiché (plus de zone à encadrer).
  const [skiOn, setSkiOn] = useState(false);
  const [skiOutings, setSkiOutings] = useState<Outing[]>([]);
  const [skiSel, setSkiSel] = useState<number | null>(null);
  const [skiText, setSkiText] = useState(false);
  const [conditions, setConditions] = useState(false);
  // Clé de la météo sur la carte : changée pour la rouvrir avec les stations allumées (lien « Stations » des Conditions).
  const [meteoCle, setMeteoCle] = useState(0);
  // Fiche d'une sortie choisie sur la carte (⛷🗺), par-dessus le panneau de la zone.
  const [skiSheet, setSkiSheet] = useState<OutingRow | null>(null);
  // 📖 Topos : liste en texte, carte des topos (points à leur départ), topo touché sur la carte.
  const [topoText, setTopoText] = useState(false);
  const [topoMapOn, setTopoMapOn] = useState(false);
  const [topos, setTopos] = useState<TopoRow[]>([]);
  const [topoSel, setTopoSel] = useState<number | null>(null);
  const [topoSheet, setTopoSheet] = useState<TopoRow | null>(null);
  const [topoPin, setTopoPin] = useState<TopoRow | null>(null);
  /** « 🗺 Sur la carte » d'un topo : carte des topos, ce topo choisi (avec son itinéraire) et cadré. */
  const showTopoOnMap = (t: TopoSheet) => {
    const row = topoRowOf(t);
    if (!row) return;
    skiMode('carteTopos');
    setTopoPin(row); setTopos([row]); setTopoSel(0);
    const b = topoBounds(t);
    if (b && map) {
      const pad = Math.round(map.getContainer().clientHeight * 0.3);
      if (b[0] === b[2] && b[1] === b[3]) map.easeTo({ center: [b[0], b[1]], zoom: Math.max(map.getZoom(), 13), duration: 700 });
      else map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: { top: 60, left: 40, right: 200, bottom: pad }, maxZoom: 15, duration: 700 });
    }
  };
  /** Ferme tous les écrans du ski. */
  const fermerSki = () => {
    setConditions(false);
    setSkiText(false); setSkiOn(false); setSkiOutings([]); setSkiSel(null); setSkiSheet(null);
    setTopoText(false); setTopoMapOn(false); setTopos([]); setTopoSel(null); setTopoSheet(null); setTopoPin(null);
  };
  /** Onglets du ski : ferme les autres écrans ski (et panneaux) puis ouvre celui choisi. */
  const skiMode = (m: SkiMode) => {
    // « Conditions » (Seb, 2/12) : par-dessus l'écran ski, qui reste ouvert dessous.
    if (m === 'conditions') { setConditions(true); return; }
    setTravel(false); setLodging(false); setOpen(false); setSearching(false);
    fermerSki();
    if (m === 'sorties') setSkiText(true);
    else if (m === 'carte') { setSkiOn(true); remettreRecherche(); }
    else if (m === 'topos') setTopoText(true);
    else setTopoMapOn(true);
  };
  const [travelRoutes, setTravelRoutes] = useState<CarRoute[]>([]);
  const [travelSel, setTravelSel] = useState(0);
  /** Mode nature : carte seule, plein écran, toute l'interface masquée. */
  // L'appli s'ouvre carte seule : le bandeau du bas (onglets) n'apparaît qu'avec ☰ (demande de Seb).
  const [nature, setNature] = useState(true);
  // ☰ (bandeau du bas) : Super User seul (Seb 26/11), en bas de la colonne de Buddies (Seb 28/11).
  // Bandeau du bas : seulement après ☰, pas quand la loupe 🔍 fait revenir l'interface (Seb 25/11).
  const [bandeau, setBandeau] = useState(false);
  const [geo, setGeo] = useState<GeolocateControl | null>(null);
  /** Petit message passager, visible même en mode nature. */
  const [toast, setToast] = useState('');
  // 📷 Photos des traces gardées sur le téléphone jusqu'au tri du soir (§7.41).
  const [photosTraces, setPhotosTraces] = useState<PhotoTrace[]>([]);
  const [triTrace, setTriTrace] = useState<SavedTrace | null>(null);
  const [bandeauTri, setBandeauTri] = useState<SavedTrace | null>(null);
  useEffect(() => {
    const l = () => void lirePhotos().then(setPhotosTraces);
    l();
    window.addEventListener(PHOTOS_TRACE_CHANGED, l);
    return () => window.removeEventListener(PHOTOS_TRACE_CHANGED, l);
  }, []);
  /** 📷 Pendant une trace : photo gardée sur le téléphone, posée sur la trace (§7.41). */
  async function prendrePhoto() {
    try {
      const d = recorder.current.points.at(-1);
      const n = await photosDeLaTrace(d ? { lon: d.lon, lat: d.lat } : null);
      if (n) setToast(`${n} photo${n > 1 ? 's' : ''} sur la trace, gardée${n > 1 ? 's' : ''} sur ton téléphone`);
    } catch (e) { setToast(String((e as Error).message ?? e)); }
  }
  /** ⏹ Trace terminée : ses photos s'y rattachent (ou sont oubliées si on ne la garde pas), puis « n photos à trier ». */
  async function apresTrace(st: SavedTrace | null) {
    await rattacher(st?.id ?? null);
    // ⭐ Note le parcours (Seb, 5/12) : proposé à l'arrêt ; la croix = plus tard (📂 Mes traces, appui long, ou le carnet).
    if (st) setParcoursANoter(st);
    // Appareil du téléphone (réglage, ou iPhone) : rien n'est encore sur la trace, le bandeau propose de choisir.
    const choisir = Capacitor.isNativePlatform() && (faconPhoto() === 'telephone' || Capacitor.getPlatform() !== 'android');
    if (st && (choisir || deLaTrace(await lirePhotos(), st.id).length)) setBandeauTri(st);
  }
  // Un message peut demander moins de temps (« Buddy count de groupe créé » : 2 s, Seb 26/11).
  // Écrire au support (Seb, 26/11) : la discussion à deux avec le Super User, avec la version et le téléphone joints.
  const infosAppareil = async () => {
    // Une ligne lisible (Seb, 27/11) : « Ordinateur Windows · version web », « Android 14 · Samsung SM-S911B · version 1.2.3 ».
    const version = await CapApp.getInfo().then((i) => i.version).catch(() => undefined);
    return Device.getInfo().then((d) => appareilLisible({ version, plateforme: d.platform, fabricant: d.manufacturer,
      modele: d.model, os: d.operatingSystem, osVersion: d.osVersion })).catch(() => (version ? `version ${version}` : 'version web'));
  };
  const ecrireAuSupport = async () => {
    try {
      const id = await ouvrirSupport(await infosAppareil());
      setAccount(false); setBuddiesDepart({ ecran: 'conv', id }); setBuddies(true);
    } catch (err) { setToast((err as Error).message); }
  };
  // Seb, 5/12 : les deux boutons de volume ensemble ou trois doigts posés ouvrent « Support Seb » avec la capture de
  // l'écran prête à envoyer ; on y tape ou on y dicte, et on discute là. Le journal part au serveur pour aider à
  // comprendre. Plus de fenêtre « Un souci, un avis ».
  // Après une capture d'écran faite avec les boutons du téléphone (Android 14+), on laisse le choix : une pastille
  // « Écrire au support ? » pendant 6 s, avec la capture prise à ce moment-là ; ignorée, elle s'en va (on capture
  // aussi sa carte pour un copain).
  const [captureProposee, setCaptureProposee] = useState<{ f: File | null } | null>(null);
  useEffect(() => {
    if (!captureProposee) return;
    const t = setTimeout(() => setCaptureProposee(null), 6000);
    return () => clearTimeout(t);
  }, [captureProposee]);
  const captureEnCours = useRef(false);
  /** Ouvre « Support Seb » avec ces images prêtes à envoyer (capture d'écran, ou images partagées depuis la galerie). */
  const supportAvec = async (images: File[]) => {
    const id = await ouvrirSupport(await infosAppareil());
    setAccount(false); setBuddiesDepart({ ecran: 'conv', id, joint: images.length ? images : undefined }); setBuddies(true);
  };
  const captureVersSupport = async (prise?: { f: File | null }) => {
    if (captureEnCours.current) return;
    captureEnCours.current = true;
    try {
      const f = prise ? prise.f : await captureEcran();
      noter('support : capture', f ? 'ok' : 'aucune');
      await supportAvec(f ? [f] : []);
      void envoyerAuServeur('souci', true).catch(() => undefined);
    } catch (err) { setToast((err as Error).message); } finally { captureEnCours.current = false; }
  };
  const captureVersSupportRef = useRef(captureVersSupport);
  captureVersSupportRef.current = captureVersSupport;
  useEffect(() => {
    const cb = () => void captureVersSupportRef.current();
    const fins = [ecouterCaptureSysteme(() => void captureEcran().then((f) => setCaptureProposee({ f }))), ecouterVolumes(cb), ecouterTroisDoigts(cb)];
    return () => fins.forEach((f) => f());
  }, []);
  const toastMs = useRef(3500);
  const toastDuree = (m: string, ms?: number) => { toastMs.current = ms ?? 3500; setToast(m); };
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), toastMs.current); toastMs.current = 3500; return () => clearTimeout(t); }, [toast]);
  /** Lieu choisi (recherche, appui long, départ d'une trace importée) : « Y aller » ouvre Google Maps. */
  const [target, setTarget] = useState<{ lon: number; lat: number; label: string } | null>(null);
  const marker = useRef<maplibregl.Marker | null>(null);
  const [visible, setVisible] = useState(true);
  const maj = useMiseAJour(visible);

  // Sortie
  const recorder = useRef(new TrackRecorder());
  const source = useRef<LocationSource | null>(null);
  const applied = useRef<GpsSettings | null>(null);
  const battery = useRef<number | null>(null);
  const stopPoint = useRef<GpsFix | null>(null);
  const [mode, setMode] = useState<GpsMode>('rando');
  const [sourceKind, setSourceKind] = useState<SourceKind>('gps');
  const [recording, setRecording] = useState(false);
  const [recorded, setRecorded] = useState<TrackPoint[]>([]);
  const [position, setPosition] = useState<GpsFix | null>(null);
  const [follow, setFollow] = useState(true);
  const [reasons, setReasons] = useState<string[]>([]);
  const [imported, setImported] = useState<TrackPoint[]>([]);
  const [status, setStatus] = useState('');

  // Hors ligne
  const [apiKey, setApiKey] = useState(DEFAULT_SCAN_KEY);
  const [progress, setProgress] = useState<DownloadProgress | null>(null);
  const [stored, setStored] = useState({ scan25: 0, planign: 0, scan25Bytes: 0, planignBytes: 0, mnt: 0, mntBytes: 0 });
  const [downloading, setDownloading] = useState('');
  const abort = useRef<AbortController | null>(null);

  // Randos libres (OpenStreetMap) d'une zone encadrée
  const [framing, setFraming] = useState(false);
  /** Le même outil rectangle sert aux randos OSM et au téléchargement hors ligne. */
  const [framingFor, setFramingFor] = useState<'randos' | 'forets' | 'horsligne'>('randos');
  const [frame, setFrame] = useState<Bbox | null>(null);
  const [trails, setTrails] = useState<Trail[]>([]);
  const [trailsMsg, setTrailsMsg] = useState('');
  const [selected, setSelected] = useState<Trail | null>(null);
  const traceHL = useMemo(() => selected ? traceCoverage(selected.segments.flat(), tilesHave).etat : null, [selected, tilesHave]);
  /** 🗺 Traces d'un buddy qui me montre sa carte pendant un appel. */
  const [invitees, setInvitees] = useState<Trail[]>([]);
  const [elevated, setElevated] = useState<ElevatedTrail | 'loading' | 'error' | null>(null);
  /** Tracé au doigt en cours, et recalage sur les chemins (IGN) ou ligne libre. */
  const [drawing, setDrawing] = useState(false);
  /** Vue 3D : carte inclinée ou tournée. */
  const [tilted, setTilted] = useState(false);
  /** Menu du bas de la trace violette, liste 📂 des traces enregistrées (null : fermée). */
  const [traceMenu, setTraceMenu] = useState(false);
  /** 🎥 Survol 3D de la trace choisie : remplace son menu tant qu'il est ouvert. */
  const [survol, setSurvol] = useState(false);
  // 🎥 Un film se fabrique sur une carte cachée : son panneau peut se fermer, le survol reste en vie avec sa trace.
  const [filmTrail, setFilmTrail] = useState<Trail | null>(null);
  const survolOuvert = survol && traceMenu && !!selected && isMine(selected.id) && !drawing;
  const survolTrail = filmTrail ?? (survolOuvert ? selected : null);
  /** ✏ Écran « Modifier » de la trace choisie, et 📍 piquer des points (maquette validée le 25/11). */
  const [modifier, setModifier] = useState(false);
  /** ⬚ Appui long sur la carte : rectangle de sélection, parti de ce point (pixels de la carte). */
  const [selection, setSelection] = useState<{ x: number; y: number } | null>(null);
  const [pique, setPique] = useState(false);
  const [pinEdit, setPinEdit] = useState<{ id: number; i: number } | null>(null);
  /** 👥 Panneau « Associer à une sortie » de la trace choisie. */
  const [associer, setAssocier] = useState(false);
  /** 🗺 Le menu de la trace de celui que je suis (Montrer ma carte), avec ses cases ; null : pas de menu chez lui. */
  const [menuSuivi, setMenuSuivi] = useState<MenuTrace | null>(null);
  useEffect(() => { if (!traceMenu) { setAssocier(false); setSurvol(false); setModifier(false); setPique(false); setPinEdit(null); } }, [traceMenu]);
  const [traceList, setTraceList] = useState<SavedTrace[] | null>(null);
  const [parcoursANoter, setParcoursANoter] = useState<SavedTrace | null>(null);
  const [drawnSlopes, setDrawnSlopes] = useState(false);
  const [drawnProfile, setDrawnProfile] = useState(false);
  /** ⛷ ski de rando / 🚵 VTT (appui long sur ⛷ pour basculer), et 🚵 type de chemin le long de la trace choisie. */
  const [activity, setActivityState] = useState<Activity>(loadActivity);
  /** Modes vélo (🚵 VTT, 🚴 route, 🚲 gravel) : durée à vélo, pente d'abord en %. */
  const vtt = isBike(activity);
  const setActivity = (a: Activity) => { setActivityState(a); saveActivity(a); setWayTypesOn(a !== 'ski'); };
  // Coche « Type de chemin » du menu de la trace (Seb) : cochée d'office en 🚵 et 🥾, absente en ⛷.
  const [wayTypesOn, setWayTypesOn] = useState(() => loadActivity() !== 'ski');
  // 🥾 / 🚵 Itinéraires Camptocamp de l'écran : liste ou carte (tracés des plus proches, façon Komoot), fiche touchée.
  const [c2c, setC2c] = useState<{ act: C2cActivity; bike?: Bike; ski?: boolean; bbox: [number, number, number, number]; center: LonLat } | null>(null);
  const [c2cRoutes, setC2cRoutes] = useState<C2cRoute[]>([]);
  const [c2cLines, setC2cLines] = useState<{ id: number; line: LonLat[] }[]>([]);
  const [c2cMap, setC2cMap] = useState(false);
  const [c2cPick, setC2cPick] = useState<{ id: number } | null>(null);
  /** « 🔍 Rechercher ici » : cadre de la carte affichée, et recherche en cours. */
  const [c2cView, setC2cView] = useState<[number, number, number, number] | null>(null);
  /** « Rechercher des itinéraires » enlevé par sa croix : il ne revient plus (Seb, 4/12). */
  const [rechercheEnlevee, setRechercheEnlevee] = useState(() => {
    try { return localStorage.getItem('rechercheItinerairesEnlevee') === '1'; } catch { return false; }
  });
  /** … sauf en repassant par le bouton d'activité et sa carte (🗺 de la liste, carte Skitour) : il revient (Seb, 4/12). */
  const remettreRecherche = () => {
    setRechercheEnlevee(false);
    try { localStorage.removeItem('rechercheItinerairesEnlevee'); } catch { /* ignoré */ }
  };
  const [c2cLoading, setC2cLoading] = useState(false);
  /** Zone des résultats qu'on vient de fermer : « Rechercher des itinéraires » ne revient qu'une fois la carte déplacée. */
  const [c2cDone, setC2cDone] = useState<[number, number, number, number] | null>(null);
  /** Tracés en cours de téléchargement (lots) : la recherche continue tant qu'il en reste. */
  const [c2cLinesBusy, setC2cLinesBusy] = useState(0);
  /** Itinéraires dont le tracé n'a pas pu venir (verrouillé par son auteur, serveur injoignable) : dits dans le bandeau. */
  const [c2cMissing, setC2cMissing] = useState(0);
  // Tracés dessinés dès qu'ils arrivent (Seb, 2/12) : une nouvelle recherche repart de zéro, mais l'arrivée d'une
  // source de plus (VisuGPX, Geotrek…) ne fait que demander les tracés manquants, sans effacer ceux déjà dessinés.
  /** 📖 Topo ouvert depuis le menu d'une trace venue d'un itinéraire trouvé. */
  const [topoTrace, setTopoTrace] = useState<C2cRoute | null>(null);
  const c2cFetch = useRef({ asked: new Set<number>(), stop: true });
  /** Recherche arrêtée par un appui sur son bouton (Seb, 4/12) : les tracés déjà là restent, on n'en ajoute plus. */
  const [c2cStopped, setC2cStopped] = useState(false);
  /** Couleurs de la légende cachées d'un appui (Seb, 4/12) : leurs tracés quittent la carte et la liste. */
  const [kmCaches, setKmCaches] = useState<number[]>(() => loadCaches(loadActivity()));
  useEffect(() => setKmCaches(loadCaches(activity)), [activity]);
  const basculeKm = (f: number) => setKmCaches((c) => { const n = c.includes(f) ? c.filter((x) => x !== f) : [...c, f]; saveCaches(activity, n); return n; });
  const c2cVus = useMemo(() => c2cRoutes.filter((r) => montre(r.lengthM, seuilsKm(activity), kmCaches)), [c2cRoutes, activity, kmCaches]);
  const stopC2c = () => { c2cFetch.current.stop = true; setC2cLinesBusy(0); setC2cStopped(true); };
  /** Tracé trouvé déjà choisi → sa trace à moi (un 2e appui la rechoisit au lieu d'en ajouter une autre). */
  const c2cMine = useRef(new Map<number, number>());
  useEffect(() => {
    const s = { asked: new Set<number>(), stop: false };
    c2cFetch.current = s;
    setC2cLines([]); setC2cLinesBusy(0); setC2cMissing(0); setC2cStopped(false);
    return () => { s.stop = true; };
  }, [c2c, c2cMap]);
  useEffect(() => {
    const s = c2cFetch.current;
    if (!c2c || !c2cMap || s.stop) return;
    const todo = byDistance(c2cRoutes.filter((r) => !s.asked.has(r.id)), c2c.center)
      .slice(0, Math.max(0, C2C_MAP_LINES - s.asked.size)).map((x) => x.r);
    if (!todo.length) return;
    todo.forEach((r) => s.asked.add(r.id));
    setC2cLinesBusy((n) => n + 1);
    void fetchLines(todo, c2c.center, (id, line) => setC2cLines((cur) => [...cur.filter((x) => x.id !== id), { id, line }]), s,
      (r) => fetchOtherSheet(r, [IA_MOT_DE_PASSE_INTEGRE, iaPassword].filter(Boolean).join('\n')), () => setC2cMissing((n) => n + 1))
      .finally(() => { if (!s.stop) setC2cLinesBusy((n) => n - 1); });
  }, [c2c, c2cMap, c2cRoutes]);
  // Les itinéraires balisés d'OpenStreetMap arrivent maintenant par le serveur, comme une source de la liste (« Balisés »,
  // Seb 4/12) : plus de demande Overpass en double ici.
  const openC2c = (act: C2cActivity, bike?: Bike, onMap = false, ski = false) => {
    if (!map) return;
    const b = map.getBounds(), c = map.getCenter();
    setTravel(false); setLodging(false); setOpen(false); setSearching(false); setSkiText(false); setSkiOn(false);
    setC2cStopped(false);
    setC2cRoutes([]); setC2cLines([]); setC2cMap(onMap); setC2cPick(null);
    setC2c({ act, bike, ski, bbox: [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()], center: { lon: c.lng, lat: c.lat } });
  };
  const closeC2c = () => { if (c2c) setC2cDone(c2c.bbox); setC2c(null); setC2cRoutes([]); setC2cLines([]); setC2cMap(false); setC2cPick(null); };
  // 🗺 Montrer ma carte montre aussi l'écran d'activité ouvert (Seb, 2/12) : je note le mien (ecranMontre.ts)…
  useEffect(() => {
    noterEcran({ e: c2c ? 'itineraires' : skiText ? 'sorties' : skiOn ? 'carte' : topoText ? 'topos' : topoMapOn ? 'carteTopos' : null,
      iti: c2c ? { act: c2c.act, bike: c2c.bike, ski: c2c.ski, bbox: c2c.bbox, center: c2c.center, carte: c2cMap } : null });
  }, [c2c, c2cMap, skiText, skiOn, topoText, topoMapOn]);
  // … et, quand je suis la carte d'un buddy, son écran s'ouvre chez moi (une fois par changement : je peux le fermer).
  const ecranRecu = useEcranRecu();
  const cleEcranRecu = useRef('');
  useEffect(() => {
    const r = ecranRecu;
    if (!r) { cleEcranRecu.current = ''; return; }
    const cle = JSON.stringify([r.e, !!r.cond, r.iti && { ...r.iti, carte: 0 }]);
    if (cle !== cleEcranRecu.current) {
      cleEcranRecu.current = cle;
      if (r.e === 'itineraires' && r.iti) {
        fermerSki();
        setC2cRoutes([]); setC2cLines([]); setC2cPick(null);
        setC2c({ act: r.iti.act, bike: r.iti.bike, ski: r.iti.ski, bbox: r.iti.bbox, center: r.iti.center });
      } else {
        closeC2c();
        if (r.e && r.e !== 'itineraires') skiMode(r.e);
        else fermerSki();
      }
      setConditions(!!r.cond);
    }
    if (r.iti) setC2cMap(r.iti.carte);
    // Fiche de sortie ou de topo ouverte hors de leur liste (depuis la carte, la recherche).
    const so = r.e !== 'sorties' ? r.sortie ?? null : null, to = r.e !== 'topos' ? r.topo ?? null : null;
    setSkiSheet((x) => ((x?.id ?? null) === (so?.id ?? null) ? x : so));
    setTopoSheet((x) => ((x?.id ?? null) === (to?.id ?? null) ? x : to));
  }, [ecranRecu]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Types de chemin de la trace choisie, repérée par son empreinte (les numéros des traces sont réutilisés). */
  const [wayRunsSel, setWayRunsSel] = useState<{ key: string; v: WayRun[] | 'loading' | 'error' } | null>(null);
  /** 🧭 Navigation sur une de mes traces (identifiant), et dernière position GPS connue. */
  const [navId, setNavIdState] = useState<number | null>(null);
  /** ⏸ Suivi en pause : GPS du bouton ◎ coupé, plus d'alerte ; ▶ reprend. */
  const [navPaused, setNavPaused] = useState(false);
  /** ⭐ Fin d'une sortie faite sur un itinéraire trouvé : « Tu la referais ? » (Seb, 4/12). */
  const [aNoter, setANoter] = useState<C2cRoute | null>(null);
  /** ⑂ Écran rallumé avant les carrefours pendant le suivi (bouton à gauche de 👖), et carrefours de la trace suivie. */
  const [junctionWake, setJunctionWake] = useState(true);
  useEffect(() => { void traceWakeEnabled().then(setJunctionWake); }, []);
  /** Vibration quand on quitte la trace suivie (bouton à gauche de ⑂). */
  const [offVibrate, setOffVibrate] = useState(true);
  useEffect(() => { void offTrackVibrateEnabled().then(setOffVibrate); }, []);
  // 👥 Retour de la page de connexion (fr.assomoutain.rando://callback) et synchro du compte au retour du réseau.
  // Connexion réussie : on ferme l'écran pour arriver sur la carte, pas sur le profil (Seb, 27/11).
  useEffect(() => ecouterCompte(setToast, () => setAccount(true), () => setAccount(false)), []);
  useEffect(() => { appliquerIcones(); appliquerNiveau(); }, []);
  // Façon d'ouvrir les icônes (flèche ou joystick) choisie par le Super User pour tout le monde (Seb, 30/11).
  useEffect(() => {
    fetch(`${API_URL}/reglages`).then((r) => (r.ok ? r.json() : null)).then((r) => {
      if (!r) return;
      faconParDefaut(r.facon_icones);
      retenirAppelsImposes(r.appels);
    }).catch(() => undefined);
  }, []);
  // 👥 Liens d'invitation (fr.assomoutain.rando://rejoindre?c=…) et synchro des Buddies.
  useEffect(() => ecouterBuddies(setToast, (planning) => {
    if (planning) { setCarteSortie(null); setBuddiesDepart({ ecran: 'planning', id: planning }); }
    setBuddies(true);
  }, (x) => { setCarteSortie(null); setBuddiesDepart({ ecran: 'album', sortie: x.id, groupe: x.groupe }); setBuddies(true); }), []);
  // 📞 Appel : la sonnerie (écran 10) et, une fois en ligne, la carte à l'écran avec la barre d'appel (écran 24).
  useSonnerie(setToast);
  // 🔔 Toucher la notification d'un message : sa conversation s'ouvre (celle d'une sortie, sur sa carte).
  const ouvrirConversation = (c: ConversationNotif) => {
    const v = vueBuddies(lireBuddies());
    const x = c.sortie ? v.sorties.find((y) => y.id === c.sortie) : undefined;
    if (x) montrerBuddies({ sortie: x, traces: v.traces.filter((t) => t.sortie === x.id), parler: true });
    else if (c.groupe) { setCarteSortie(null); setBuddiesDepart({ ecran: 'conv', id: c.groupe }); setBuddies(true); }
    // Invitation dans un groupe reçue dans l'appli (§7.37) : la liste des groupes, où on rejoint ou refuse.
    else if (c.cle.startsWith('invitation:')) { setCarteSortie(null); setBuddiesDepart(undefined); setBuddies(true); }
    // 🗺 « Suivre » sur la notification d'une carte partagée : la carte suit tout de suite (Seb, 27/11).
    if (c.carte) {
      const nom = x?.nom ?? groupesBuddies(lireBuddies()).find((g) => g.id === c.groupe)?.nom ?? '';
      void suivreUneCarte(c.carte, x ? { sortie: x.id } : { groupe: c.groupe }, nom).catch((err: Error) => setToast(err.message || 'Impossible de suivre sa carte'));
    }
  };
  useNotifMessages(ouvrirConversation);
  // 🔔 Ouverture après des notifications : une fenêtre dit ce qui est arrivé (Seb, 26/11).
  const [arrivees, vuArrivees] = useNotifsAExpliquer();
  const appel = useAppel();
  /**
   * 🗺 Partager ma carte (Seb, 27/11) : l'icône sous la loupe. Verte = je partage, un appui arrête. En appel, elle
   * partage avec l'appel ; sinon « Partager ma carte avec qui ? » (groupes, sorties, buddies ; derniers choisis d'abord).
   */
  const [partageQui, setPartageQui] = useState(false);
  const [positionQui, setPositionQui] = useState(false);
  // 📍 Partages › Épingle (Seb, 5/12) ; celles mises « aussi sur ma trace en cours » attendent la fin de la trace.
  const [poserEpingle, setPoserEpingle] = useState(false);
  const [garer, setGarer] = useState(false);
  const epinglesTrace = useRef<Pin[]>((() => { try { return JSON.parse(localStorage.getItem('epingles-trace-en-cours') ?? '[]') as Pin[]; } catch { return []; } })());
  const garderEpinglesTrace = (l: Pin[]) => { epinglesTrace.current = l; try { localStorage.setItem('epingles-trace-en-cours', JSON.stringify(l)); } catch { /* sans mémoire */ } };
  /** Sommets dans la caméra (Seb, 5/12, spec/sommets-camera.md). */
  const [sommets, setSommets] = useState(false);
  const partagerCarte = () => {
    const a = appelEnCours();
    if (a?.jeMontre) { montrerMaCarte(false); setToast('Tu ne montres plus ta carte'); return; }
    if (a?.suit) { reprendreMaCarte(); return; }
    if (a && !a.muette && a.phase === 'en_ligne') { montrerMaCarte(true); setToast('Tes buddies suivent ta carte'); return; }
    if (a && !a.muette) { if (!a.carteDesQue) montrerMaCarteDesQue(); setToast('Ta carte sera montrée dès qu’ils décrochent'); return; }
    if (a?.muette) void raccrocher(); // j'attendais une carte qui ne vient pas
    setPartageQui(true);
  };
  // Une carte montrée depuis la messagerie (salle muette) n'est pas un appel : la messagerie reste là (Seb, 27/11).
  const enAppel = !!appel && appel.phase !== 'sonne' && !appel.muette;
  useEffect(() => { if (enAppel) setBuddies(false); }, [enAppel]);
  // 📍 Épingle enfoncée dans une sortie : la position part toutes les 5 minutes (spec/buddies.md §5.9).
  useEpingle();
  const [junctions, setJunctions] = useState<{ id: number; pts: LonLat[] | null }>({ id: 0, pts: null });
  const setNavId = (id: number | null) => { setNavIdState(id); setNavPaused(false); };
  // Traces affichées et suivi en cours gardés quand l'appli se ferme ; remis à la réouverture (le suivi reprend).
  const shownLoaded = useRef(false);
  const [pendingNav, setPendingNav] = useState<{ id: number; paused: boolean } | null>(null);
  useEffect(() => {
    void loadShown().then((st) => {
      shownLoaded.current = true;
      if (st.trails.length) setTrails((prev) => [...st.trails, ...prev.filter((x) => !st.trails.some((y) => y.id === x.id))]);
      if (st.navId != null) setPendingNav({ id: st.navId, paused: st.navPaused });
    });
  }, []);
  const [navPos, setNavPos] = useState<{ lon: number; lat: number; acc: number } | null>(null);
  /** 📶 Hors ligne de la trace sélectionnée : message affiché dans son menu. */
  const [traceOffline, setTraceOffline] = useState<{ id: number; msg: string } | null>(null);
  /** Curseur de pente : distance le long de la rando affichée. */
  const [profCursor, setProfCursor] = useState<number | null>(null);
  const profile = useMemo(() => (elevated && typeof elevated === 'object' ? buildProfile(elevated.segments) : null), [elevated]);
  useEffect(() => setProfCursor(null), [elevated]);
  // « Afficher la pente » du menu de la trace violette : étiquettes sur cette trace seule.
  const drawnSel = selected != null && isMine(selected.id);
  // Le calque des pentes ne met plus d'étiquettes sur la trace (Seb, 30/11 : « Je ne veux pas les pentes sur la trace »).
  const slopeTags = useMemo(
    () => (drawnSel && drawnSlopes && profile ? slopeLabels(profile, undefined, undefined, vtt) : []),
    [profile, drawnSel, drawnSlopes, vtt]);
  // Types de chemin de la trace choisie, en 🚵 🚴 🚲 🥾 (Seb : aussi gravel et marche, et pas seulement mes traces :
  // sentiers balisés et itinéraires touchés sur la carte aussi) : gardés sur le téléphone, sinon cherchés sur le réseau.
  const wantWays = activity !== 'ski' && wayTypesOn && selected != null;
  const selKey = useMemo(() => (selected ? lineKey(selected.segments.flat()) : ''), [selected]);
  useEffect(() => {
    if (!wantWays || !selected) return;
    const line = selected.segments.flat(), key = selKey;
    if (wayRunsSel?.key === key && wayRunsSel.v !== 'error') return;
    setWayRunsSel({ key, v: 'loading' });
    void wayRunsFor(line)
      .then((v) => setWayRunsSel((cur) => (cur?.key === key ? { key, v } : cur)))
      .catch(() => setWayRunsSel((cur) => (cur?.key === key ? { key, v: 'error' } : cur)));
  }, [wantWays, selKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const selRuns = wantWays && selected && wayRunsSel?.key === selKey ? wayRunsSel.v : null;
  // Dès qu'une de mes traces s'affiche (dessinée, chargée, rouverte), ses types de chemin sont calculés en avance et gardés.
  useEffect(() => { for (const t of trails) if (isMine(t.id)) prefetchWays(t.segments.flat()); }, [trails]);
  const wayLines = useMemo(() => (selected && Array.isArray(selRuns) ? wayRunLines(selected.segments.flat(), selRuns) : []), [selected, selRuns]);
  // « recaler sur sentiers » : toujours décoché quand on ouvre ✏, rien n'est retenu (Seb, 25/11).
  const [onPaths, setOnPaths] = useState(false);
  const trailsAbort = useRef<AbortController | null>(null);
  // Randos trouvées sur le web par Claude (via le relais du VPS) : un point par rando.
  const [iaPassword, setIaPassword] = useState('');
  const [webHikes, setWebHikes] = useState<WebHike[]>([]);
  const [webMsg, setWebMsg] = useState('');
  const [hikeSel, setHikeSel] = useState<number | null>(null);
  const webAbort = useRef<AbortController | null>(null);

  // Forêts par essence (BD Forêt IGN) d'une zone
  const [forests, setForests] = useState<Forest[]>([]);
  const [forestsMsg, setForestsMsg] = useState('');
  /** Essences choisies dans la liste ; vide : toutes les forêts sont dessinées. */
  const [forestFilter, setForestFilter] = useState<Set<string>>(new Set());
  const forestsAbort = useRef<AbortController | null>(null);
  /** Recherche des forêts en cours (🌲 allumé, un appui l'annule). */
  const [forestsLoading, setForestsLoading] = useState(false);

  // Mesures (rafraîchies à la demande pour ne pas réveiller l'écran inutilement)
  const [, setTick] = useState(0);
  const [map, setMap] = useState<MlMap | null>(null);
  // Tracer au doigt et encadrer une zone se font sur la carte à plat : on quitte la 3D.
  useEffect(() => { if ((drawing || framing) && tilted) map?.jumpTo({ pitch: 0, bearing: 0 }); }, [drawing, framing, tilted, map]);
  // Itinéraires sur la carte : on suit les déplacements pour proposer « 🔍 Rechercher ici » hors de la zone cherchée.
  useEffect(() => {
    if (!map) { setC2cView(null); return; }
    const seen = () => { const b = map.getBounds(); setC2cView([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]); };
    seen();
    map.on('moveend', seen);
    return () => { map.off('moveend', seen); };
  }, [map, c2c, c2cMap]);
  // Hors de France, la carte du pays au centre remplace le fond choisi (Seb, 3/12).
  const [pays, setPays] = useState<string | null>(null);
  useEffect(() => {
    if (!map) { setPays(null); return; }
    const seen = () => { const c = map.getCenter(); setPays(map.getZoom() < COUNTRY_MAP_FROM ? null : paysCarte(c.lng, c.lat)); };
    seen();
    map.on('moveend', seen);
    return () => { map.off('moveend', seen); };
  }, [map]);
  /** Lieu choisi dans le champ de la liste des itinéraires : la carte y va, la recherche s'y refait. */
  const placeC2c = (p: { lon: number; lat: number; zoom: number }) => {
    if (!map || !c2c) return;
    map.jumpTo({ center: [p.lon, p.lat], zoom: Math.min(p.zoom, 12) });
    const b = map.getBounds();
    setC2cStopped(false);
    setC2cPick(null);
    setC2c({ ...c2c, bbox: [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()], center: { lon: p.lon, lat: p.lat } });
  };
  const searchHere = () => {
    if (!map || !c2c) return;
    const b = map.getBounds(), c = map.getCenter();
    setC2cStopped(false);
    setC2cPick(null);
    setC2c({ ...c2c, bbox: [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()], center: { lon: c.lng, lat: c.lat } });
  };
  /** Centre la carte sur un point (départ ou sommet d'une sortie), après le cadrage automatique de la sortie. */
  const flyTo = (at?: [number, number]) => { if (at) window.setTimeout(() => map?.flyTo({ center: at, zoom: Math.max(map.getZoom(), 14) }), 700); };
  const [camBench, setCamBench] = useState<CameraBenchResult | 'running' | null>(null);

  useEffect(() => {
    (async () => {
      const k = (await Preferences.get({ key: 'apiKey' })).value;
      if (k) { prefs.apiKey = k; setApiKey(k); }
      setIaPassword((await Preferences.get({ key: 'iaPassword' })).value ?? '');
      await refreshStored();
      if (await recorder.current.restore()) {
        // Si le système a tué l'appli pendant la sortie, le service natif a continué à noter les positions.
        if (Capacitor.isNativePlatform()) {
          const after = recorder.current.last?.time ?? 0;
          recorder.current.add((await EcoLocation.drainBuffer()).fixes.filter((f) => f.time > after));
        }
        // Le parcours récupéré devient une trace comme une autre dans 📂 Mes traces (Seb, 4/12) : plus de trait
        // orange à part, qu'on ne pouvait ni sélectionner ni effacer.
        const pts = recorder.current.points;
        if (pts.length >= 2) {
          const t0 = pts[0].time;
          const st = await saveTrace(defaultTraceName(t0 ? new Date(t0) : new Date()).replace('Tracé', 'Parcours'), pts.map((p) => ({ lon: p.lon, lat: p.lat })), false);
          await writeTraceFile(st).catch(() => null);
          setToast(`📂 Parcours GPS précédent rangé dans Mes traces : « ${st.name} »`);
          await apresTrace(st);
        }
        await clearRecorded();
      }
    })();
    // Le panneau du bas est toujours fermé quand on ouvre l'appli, même en revenant de l'arrière-plan (demande de Seb).
    const sub = CapApp.addListener('appStateChange', ({ isActive }) => { setVisible(isActive); if (isActive) setOpen(false); });
    const onVis = () => setVisible(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', onVis);
    return () => { void sub.then((h) => h.remove()); document.removeEventListener('visibilitychange', onVis); };
  }, []);

  /** Recalcule les réglages GPS et ne les envoie au natif que s'ils changent. */
  const adapt = useCallback(async (isVisible: boolean) => {
    if (!source.current) return;
    const r = recorder.current;
    const d = decideSettings({ mode, lastKept: r.last, latest: r.latest, appVisible: isVisible, battery: battery.current, onTrace: recByTrace.current, now: Date.now(), stopPoint: stopPoint.current });
    stopPoint.current = d.stopPoint;
    setReasons(d.reasons);
    if (sameSettings(applied.current, d.settings)) return;
    applied.current = d.settings;
    bench('gps-settings', { ...d.settings, reasons: d.reasons });
    // 📓 Pour comprendre un parcours qui coupe les virages (Seb, 4/12) : chaque changement de réglage du GPS.
    noter('GPS réglé', `${d.settings.intervalMs / 1000} s`, `${d.settings.minDistanceM} m`, d.settings.priority, d.reasons.join(', '),
      battery.current != null ? `batterie ${Math.round(battery.current * 100)} %` : '', `rejetées ${metrics.gpsRejected}/${metrics.gpsFixes}`);
    await source.current.update(d.settings);
  }, [mode]);

  const onFixes = useCallback((fixes: GpsFix[]) => {
    const kept = recorder.current.add(fixes);
    const last = fixes[fixes.length - 1];
    // En arrière-plan le JS reçoit toujours les lots (pour les règles d'économie)
    // mais ne touche pas à l'affichage : le rendu sera fait au retour.
    if (document.visibilityState === 'visible') {
      setPosition(last);
      if (kept) setRecorded([...recorder.current.points]);
    }
    void adapt(document.visibilityState === 'visible');
  }, [adapt]);

  useEffect(() => {
    if (!recording) return;
    void adapt(visible);
    if (visible) setRecorded([...recorder.current.points]);
    else void recorder.current.save();
  }, [visible, recording, adapt, onFixes]);

  // À l'arrêt, le filtre de distance natif ne laisse plus rien passer : il faut une horloge
  // pour constater les 2 min sans position. Une fois par 30 s suffit.
  useEffect(() => {
    if (!recording) return;
    const id = setInterval(() => void adapt(document.visibilityState === 'visible'), 30_000);
    return () => clearInterval(id);
  }, [recording, adapt]);

  // Niveau de batterie : lu toutes les 5 min pendant l'enregistrement seulement.
  useEffect(() => {
    if (!recording) return;
    const read = () => Device.getBatteryInfo().then((b) => { battery.current = b.batteryLevel ?? null; }).catch(() => {});
    void read();
    const id = setInterval(read, 5 * 60_000);
    return () => clearInterval(id);
  }, [recording]);

  // Appui long sur la carte : choisir un lieu où aller.
  useEffect(() => {
    if (!map) return;
    // Pendant un appel, l'appui long montre l'endroit aux autres (👉, spec §5.7) au lieu d'y aller.
    const onLong = (e: maplibregl.MapMouseEvent) => {
      // Pas sur une épingle ou un rond de « Modifier » (on les déplace par appui long), ni pendant « Modifier ».
      if ((e.originalEvent?.target as Element | null)?.closest?.('.pin, .edit-rond') || document.querySelector('.trace-edit, .draw-banner')) return;
      // Sinon : rectangle de sélection des traces et épingles (Seb, 25/11, à la place du « Point choisi »).
      if (!montrer(e.lngLat.lng, e.lngLat.lat)) setSelection({ x: e.point.x, y: e.point.y });
    };
    map.on('contextmenu', onLong);
    return () => { map.off('contextmenu', onLong); };
  }, [map]);

  // Calque Hors ligne (Seb, 03/12) : un appui court sur un endroit vide de la carte fait apparaître le sélectionneur
  // de tuiles ; s'il est déjà là, un nouvel appui l'enlève. Un appui sur une trace ou un point garde son effet.
  useEffect(() => {
    if (!map || !showOffline) return;
    const touchables = ['trails-hit', 'travel-hit', 'c2c', 'c2c-lines-hit', 'web-hikes', 'ski', 'ski-park', 'topos', 'drone-zones'];
    const onTap = (e: maplibregl.MapMouseEvent) => {
      if ((e.originalEvent?.target as Element | null)?.closest?.('.maplibregl-marker, .pin, .edit-rond')) return;
      if (document.querySelector('.trace-edit, .draw-banner')) return;
      if (map.queryRenderedFeatures(e.point, { layers: touchables.filter((l) => map.getLayer(l)) }).length) return;
      setSelection((s) => (s ? null : { x: e.point.x, y: e.point.y }));
    };
    map.on('click', onTap);
    return () => { map.off('click', onTap); };
  }, [map, showOffline]);

  // Le repère « Point choisi » ne reste jamais seul sur la carte (Seb, 25/11) : il part quand on touche la carte
  // ailleurs, quand une trace ou « Modifier » s'ouvre, et ne s'affiche qu'avec son bandeau (✕ pour l'enlever).
  useEffect(() => { if (traceMenu || modifier) setTarget(null); }, [traceMenu, modifier]);
  useEffect(() => {
    if (!map || !target) return;
    // Seulement si c'est encore ce repère : toucher une rando en pose un nouveau, qu'on garde.
    const off = () => setTarget((cur) => (cur === target ? null : cur));
    // Un peu plus tard : le doigt qu'on lève après l'appui long fait aussi un « toucher ».
    const t = setTimeout(() => map.once('click', off), 700);
    return () => { clearTimeout(t); map.off('click', off); };
  }, [map, target]);
  // Plus de gros repère rouge (Seb, 25/11) ni de bandeau en haut (Seb, 1/12, maquettes/panneaux-discrets).
  // Seb, 2/12 (maquette B) : un point sur le lieu exact, l'étiquette « nom · itinéraire · météo · ✕ » à côté (Seb 2/12, maquette v3 A), reliée par un trait,
  // pour ne plus cacher le lieu ; repliée en losange quand on voit de loin. Elle part au ✕ ou au toucher de la carte.
  const [bulleLieu, setBulleLieu] = useState<HTMLElement | null>(null);
  const [lieuOuvertLoin, setLieuOuvertLoin] = useState(false);
  useEffect(() => {
    marker.current?.remove();
    marker.current = null;
    setBulleLieu(null);
    setLieuOuvertLoin(false);
    if (!map || !target || searching) return;
    const el = document.createElement('div');
    el.className = 'lieu';
    // Les touchers sur l'étiquette ne doivent pas compter comme un toucher de la carte (qui la ferme).
    el.addEventListener('click', (e) => e.stopPropagation());
    marker.current = new maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat([target.lon, target.lat]).addTo(map);
    setBulleLieu(el);
  }, [map, target, searching]);
  useEffect(() => {
    if (!map || !bulleLieu || !target) return;
    const placer = () => {
      const bulle = bulleLieu.querySelector<HTMLElement>('.lieu-bulle');
      const trait = bulleLieu.querySelector('line');
      if (!bulle || !trait) return;
      const replie = map.getZoom() < ZOOM_LIEU_REPLIE && !lieuOuvertLoin;
      bulleLieu.classList.toggle('replie', replie);
      if (replie) return;
      // Au-dessus du point, décalée du côté libre, jamais sous la colonne d'icônes ni hors de l'écran.
      const p = map.project([target.lon, target.lat]);
      const c = map.getContainer().getBoundingClientRect();
      const q = document.querySelector('.quick')?.getBoundingClientRect();
      let min = 8, max = c.width - 8;
      if (q && q.width) { if (q.left - c.left > c.width / 2) max = q.left - c.left - 8; else min = q.right - c.left + 8; }
      const w = bulle.offsetWidth, h = bulle.offsetHeight;
      let x = p.x + 16;
      if (x + w > max) x = p.x - 16 - w;
      x = Math.max(min, Math.min(x, max - w));
      const y = p.y - 52 - h < 70 ? p.y + 52 : p.y - 52 - h;
      bulle.style.transform = `translate(${Math.round(x - p.x)}px, ${Math.round(y - p.y)}px)`;
      trait.setAttribute('x2', String(Math.max(x + 28, Math.min(p.x, x + w - 28)) - p.x));
      trait.setAttribute('y2', String((y > p.y ? y : y + h) - p.y));
    };
    placer();
    map.on('move', placer);
    return () => { map.off('move', placer); };
  }, [map, bulleLieu, target, lieuOuvertLoin]);

  async function startRecording() {
    setStatus('');
    recorder.current.reset();
    recorder.current.filter = filterForMode(mode);
    setRecorded([]);
    const src = sourceKind === 'gps' ? defaultSource() : new ReplaySource('./la-ciotat-rando.gpx', sourceKind === 'sim10' ? 10 : 60);
    stopPoint.current = null;
    const d = decideSettings({ mode, lastKept: null, latest: null, appVisible: true, battery: battery.current, onTrace: recByTrace.current, now: Date.now(), stopPoint: null });
    try {
      await src.start(d.settings, onFixes);
      source.current = src;
      applied.current = d.settings;
      setRecording(true);
      bench('recording-start', { source: src.name, mode, ...d.settings });
    } catch (e) {
      setStatus(String((e as Error).message ?? e));
    }
  }

  /** ⏸ : GPS de l'enregistrement coupé, le parcours déjà fait est gardé ; ▶ reprend à la suite. */
  async function pauseRecording() {
    await source.current?.stop();
    source.current = null; applied.current = null;
    await recorder.current.save();
  }
  async function resumeRecording() {
    if (source.current || !recording) return;
    const src = defaultSource();
    const d = decideSettings({ mode, lastKept: null, latest: null, appVisible: true, battery: battery.current, onTrace: recByTrace.current, now: Date.now(), stopPoint: null });
    try { await src.start(d.settings, onFixes); source.current = src; applied.current = d.settings; }
    catch (e) { setToast(String((e as Error).message ?? e)); }
  }

  async function stopRecording() {
    await source.current?.stop();
    source.current = null;
    applied.current = null;
    setRecording(false);
    await recorder.current.save();
    bench('recording-stop', { points: recorder.current.points.length, fixes: metrics.gpsFixes, batches: metrics.gpsBatches });
  }

  /** Le parcours enregistré est devenu une de mes traces (ou n'est pas gardé) : on efface le trait orange et le fichier. */
  async function clearRecorded() {
    garderEpinglesTrace([]);
    recorder.current.reset();
    await recorder.current.save();
    setRecorded([]);
  }

  async function exportGpx() {
    const name = `sortie-${new Date().toISOString().slice(0, 16).replace(':', 'h')}`;
    setStatus(`GPX enregistré : ${await recorder.current.exportGpx(name)}`);
  }

  async function importGpx(file: File) {
    try {
      const t = parseGpx(await file.text());
      setImported(t.points);
      if (t.points[0]) setTarget({ lon: t.points[0].lon, lat: t.points[0].lat, label: `Départ de « ${t.name} »` });
      const s = computeStats(t.points);
      setStatus(`« ${t.name} » : ${formatKm(s.distanceM)}, D+ ${Math.round(s.gainM)} m`);
    } catch (e) {
      setStatus(`Import impossible : ${(e as Error).message}`);
    }
  }

  async function saveKey(k: string) {
    setApiKey(k);
    prefs.apiKey = k;
    await Preferences.set({ key: 'apiKey', value: k });
  }

  async function testKey() {
    setStatus('Vérification de la clé…');
    try {
      const c = await checkLayer(LAYERS.scan25, apiKey);
      setStatus(c.found
        ? `Clé OK. SCAN 25 servi en PM du zoom ${c.minZoom} au zoom ${c.maxZoom} (${c.formats?.join(', ')}).`
        : 'La clé répond mais la couche SCAN25TOUR est absente : clé sans droits SCAN ?');
    } catch (e) {
      setStatus(`Échec : ${(e as Error).message}`);
    }
  }

  async function refreshStored() {
    const scan = await getTileStore(LAYERS.scan25);
    const plan = await getTileStore(LAYERS.planign);
    const mnt = await getTileStore(MNT_LAYER);
    setStored({ scan25: scan.count(), planign: plan.count(), scan25Bytes: scan.bytes(), planignBytes: plan.bytes(), mnt: mnt.count(), mntBytes: mnt.bytes() });
    // Cartes suisse et espagnole : comptées avec le SCAN 25 (carte détaillée) pour les carrés verts.
    const sk = [...scan.keys(), ...(await getTileStore(SWISS_LAYER)).keys(), ...(await getTileStore(SPAIN_LAYER)).keys()], pk = [...plan.keys()];
    setCover(coverageGeoJson([...sk, ...pk]));
    setTileKeys({ scan: sk, plan: pk });
  }

  /**
   * Étapes d'un téléchargement hors ligne : le fond affiché (zooms 10 à 16) sur les tuiles données,
   * puis le relief pour les ombres (zooms 10 à 14) sur le rectangle donné, pour le film sans réseau.
   */
  function offlineSteps(tilesFor: (minZoom: number, maxZoom: number) => TileCoord[], reliefBbox: Bbox, mode: BaseMode = baseLayer) {
    // Carte suisse en plus, seulement pour les tuiles qui touchent la Suisse (aucune pour une zone en France).
    const swiss = swissTiles(tilesFor(OFFLINE_MIN_ZOOM, OFFLINE_MAX_ZOOM));
    // Pareil pour l'Espagne.
    const spain = spainTiles(tilesFor(OFFLINE_MIN_ZOOM, OFFLINE_MAX_ZOOM));
    return [
      ...offlinePlan(mode, OFFLINE_MIN_ZOOM, OFFLINE_MAX_ZOOM).map((st) => {
        const layer = LAYERS[st.layer];
        // Les cartes IGN sont vides en pleine Suisse et en pleine Espagne : on ne les y demande pas.
        return { layer, label: `${layer.label}, zooms ${st.minZoom} à ${st.maxZoom}`, tiles: tilesFor(st.minZoom, st.maxZoom).filter((t) => swissPart(t) !== 'in' && spainPart(t) !== 'in'),
          url: (t: TileCoord) => wmtsTileUrl(layer, t.z, t.x, t.y, apiKey) };
      }),
      ...(swiss.length ? [{ layer: SWISS_LAYER, label: `${SWISS_LAYER.label}, zooms ${OFFLINE_MIN_ZOOM} à ${OFFLINE_MAX_ZOOM}`, tiles: swiss, url: swissTileUrl }] : []),
      ...(spain.length ? [{ layer: SPAIN_LAYER, label: `${SPAIN_LAYER.label}, zooms ${OFFLINE_MIN_ZOOM} à ${OFFLINE_MAX_ZOOM}`, tiles: spain, url: spainTileUrl }] : []),
      { layer: MNT_LAYER, label: `${MNT_LAYER.label}, pour les ombres`, tiles: mntTilesForZone(reliefBbox).filter((t) => swissPart(t) !== 'in' && spainPart(t) !== 'in' && inIgnZone(t)), url: mntTileUrl },
      ...reliefAilleurs(reliefBbox),
      // Carte Soleil (calculée sur le VPS, France) : ce mois-ci et le suivant, énergie et durée (≈ 1 Mo par zone).
      ...[moisDuJour(), moisDuJour() % 12 + 1].flatMap((mois) => (['energie', 'duree'] as Mesure[]).map((m) => ({
        layer: soleilLayer(m, mois), label: `Ensoleillement, ${MOIS[mois - 1]}${m === 'duree' ? ' (durée)' : ''}`,
        tiles: mntTilesForZone(reliefBbox).filter((t) => t.z <= SOLEIL_MAX_ZOOM && inIgnZone(t)), url: soleilUrl(m, mois) }))),
    ];
  }

  /** Relief hors de France (aucune tuile pour une zone en pleine France) : swissALTI3D en Suisse, mondial ailleurs. */
  function reliefAilleurs(reliefBbox: Bbox) {
    const hors = mntTilesForZone(reliefBbox).filter((t) => !inFullFrance(t));
    const swiss = new Map<string, TileCoord>();
    for (const t of hors) if (swissPart(t) !== 'out') for (const g of swissDemTilesFor(t)) swiss.set(`${g.z}/${g.x}/${g.y}`, g);
    const world = hors.filter((t) => swissPart(t) !== 'in');
    return [
      ...(swiss.size ? [{ layer: SWISS_DEM_LAYER, label: `${SWISS_DEM_LAYER.label}, pour la 3D et les ombres`, tiles: [...swiss.values()], url: swissDemUrl }] : []),
      ...(world.length ? [{ layer: WORLD_DEM_LAYER, label: `${WORLD_DEM_LAYER.label}, pour la 3D et les ombres`, tiles: world, url: worldDemUrl }] : []),
    ];
  }

  async function runDownload(steps: ReturnType<typeof offlineSteps>) {
    abort.current = new AbortController();
    let failed = 0;
    for (const step of steps) {
      if (abort.current.signal.aborted) break;
      const store = await getTileStore(step.layer);
      setDownloading(step.label);
      bench('download-start', { layer: step.layer.id, tiles: step.tiles.length });
      const res = await downloadTiles(store, step.tiles, step.url, setProgress, abort.current.signal);
      failed += res.failed;
      bench('download-end', { layer: step.layer.id, ...res });
    }
    setDownloading('');
    await refreshStored();
    return { failed, aborted: abort.current.signal.aborted };
  }

  /** Télécharge le rectangle choisi sur la carte, pour le fond affiché. */
  async function downloadZone(bbox: Bbox) {
    const steps = offlineSteps((a, b) => tilesForBbox(bbox, a, b), bbox);
    const total = steps.slice(0, -1).reduce((n, st) => n + st.tiles.length, 0);
    if (total > MAX_ZONE_TILES) {
      setStatus(`Zone trop grande (${total} tuiles, maximum ${MAX_ZONE_TILES}) : trace un rectangle plus petit.`);
      return;
    }
    setStatus(`Rectangle : ${total} tuiles, environ ${formatMo(total * TILE_BYTES_ESTIMATE)}.`);
    const r = await runDownload(steps);
    // Noms des sommets, cols, lieux-dits… de la zone : la loupe 🔍 les trouve ensuite sans réseau.
    if (!r.aborted) { await savePlaceNames(bbox).catch(() => 0); await saveDrones(bbox); }
  }

  /** 📶 Cartes et relief dans un couloir d'environ 1 km autour d'une de mes traces. */
  function traceSteps(t: Trail) {
    const line = t.segments.flat();
    return offlineSteps((a, b) => tilesForCorridor(line, CORRIDOR_M, a, b), lineBbox(line, CORRIDOR_M));
  }

  /** Tuiles du couloir déjà sur le téléphone : la coche ✓ du menu de la trace. */
  async function traceOfflineReady(t: Trail) {
    for (const st of traceSteps(t)) {
      const store = await getTileStore(st.layer);
      if (st.tiles.some((x) => !store.has(x))) return false;
    }
    return true;
  }

  async function downloadTrace(t: Trail, ask = false) {
    if (downloading) { setTraceOffline({ id: t.id, msg: 'Un téléchargement est déjà en cours, patiente un peu.' }); return; }
    const steps = traceSteps(t);
    const missing: number[] = [];
    for (const st of steps) { const store = await getTileStore(st.layer); missing.push(st.tiles.filter((x) => !store.has(x)).length); }
    const total = missing.reduce((a, b) => a + b, 0);
    // Noms des lieux autour de la trace, pour la loupe 🔍 sans réseau (rien à faire s'ils sont déjà là).
    const names = () => Promise.all([savePlaceNames(lineBbox(t.segments.flat(), CORRIDOR_M)).catch(() => 0), saveDrones(lineBbox(t.segments.flat(), CORRIDOR_M))]);
    if (!total) { void junctionsFor(t.segments.flat()).catch(() => null); void names(); setTraceOffline({ id: t.id, msg: '✓ Cartes et relief déjà disponibles hors ligne autour de cette trace.' }); return; }
    const mapTiles = missing.slice(0, -1).reduce((a, b) => a + b, 0);
    if (mapTiles > MAX_ZONE_TILES) {
      setTraceOffline({ id: t.id, msg: `Trace trop longue pour le hors ligne d'un coup (${mapTiles} tuiles, maximum ${MAX_ZONE_TILES}).` });
      return;
    }
    const size = formatMo(mapTiles * TILE_BYTES_ESTIMATE);
    if (ask && !window.confirm(`Télécharger les cartes à 1 km autour de « ${t.name} » pour le hors ligne (environ ${size}) ?`)) return;
    setTraceOffline({ id: t.id, msg: `📶 Téléchargement des cartes autour de la trace (environ ${size})…` });
    const r = await runDownload(steps);
    // ⑂ Carrefours de la trace, gardés pour l'écran rallumé avant les carrefours hors ligne.
    if (!r.aborted) { await junctionsFor(t.segments.flat()).catch(() => null); await names(); }
    setTraceOffline({ id: t.id, msg: r.aborted ? 'Téléchargement arrêté.'
      : r.failed ? `Téléchargement terminé, mais ${r.failed} tuiles ont échoué (réseau ?) : relance 📶 Hors ligne.`
      : '✓ Cartes et relief disponibles hors ligne autour de cette trace.' });
  }

  async function clearZone() {
    for (const l of [LAYERS.scan25, LAYERS.planign, MNT_LAYER, ...MOIS.flatMap((_, i) => [soleilLayer('energie', i + 1), soleilLayer('duree', i + 1)]), SWISS_DEM_LAYER, WORLD_DEM_LAYER, SWISS_LAYER, SPAIN_LAYER]) await (await getTileStore(l)).clear();
    await clearPlaceNames();
    await clearDroneZones();
    setDroneZones({ type: 'FeatureCollection', features: [] });
    await refreshStored();
    setProgress(null);
  }

  async function searchTrails(b: Bbox) {
    setFraming(false);
    setOpen(true);
    setTab('randos');
    if (zoneTooBig(b)) {
      setTrailsMsg(`Zone trop grande : encadre au plus ${Math.round(MAX_ZONE_DEG * 100)} km de côté environ.`);
      return;
    }
    setFrame(b);
    void searchWebHikes(b);
    setTrails((prev) => prev.filter((x) => isMine(x.id)));
    if (!selected || !isMine(selected.id)) { setSelected(null); setElevated(null); }
    setTrailsMsg('Recherche des randos dans OpenStreetMap…');
    trailsAbort.current?.abort();
    const ctrl = new AbortController();
    trailsAbort.current = ctrl;
    const t0 = performance.now();
    try {
      const found = await fetchTrails(b, ctrl.signal);
      bench('trails-search', { found: found.length, ms: Math.round(performance.now() - t0) });
      setTrails((prev) => [...prev.filter((x) => isMine(x.id)), ...found]);
      setTrailsMsg(found.length ? `${found.length} rando${found.length > 1 ? 's' : ''} balisée${found.length > 1 ? 's' : ''} trouvée${found.length > 1 ? 's' : ''}. Touche-en une (liste ou carte).`
        : 'Aucune rando balisée dans OpenStreetMap sur cette zone.');
    } catch (e) {
      if (!ctrl.signal.aborted) setTrailsMsg(`Recherche impossible (pas de réseau ? serveur saturé ?) : ${(e as Error).message}`);
    }
  }

  async function searchWebHikes(b: Bbox) {
    webAbort.current?.abort();
    setWebHikes([]); setHikeSel(null);
    const pwd = IA_MOT_DE_PASSE_INTEGRE || iaPassword;
    if (!pwd) { setWebMsg('Pour ajouter les randos trouvées sur le web, saisis le mot de passe de recherche ci-dessous.'); return; }
    const ctrl = new AbortController();
    webAbort.current = ctrl;
    setWebMsg('Je cherche des randos sur le web (1 à 2 minutes)…');
    const t0 = performance.now();
    try {
      const r = await fetchWebHikes(b, pwd, ctrl.signal);
      bench('web-hikes', { found: r.hikes.length, cache: r.cache, ms: Math.round(performance.now() - t0) });
      setWebHikes(r.hikes);
      setWebMsg((r.hikes.length ? `${r.hikes.length} rando${r.hikes.length > 1 ? 's' : ''} trouvée${r.hikes.length > 1 ? 's' : ''} sur le web (points orange). Touche un point pour ouvrir sa page.`
        : 'Aucune page de rando trouvée sur cette zone.') + ' ' + costLine(r.cost, r.cache));
    } catch (e) {
      if (!ctrl.signal.aborted) setWebMsg(`Recherche web impossible : ${(e as Error).message}`);
    }
  }

  function selectHike(i: number | null) {
    setHikeSel(i);
    if (i == null) return;
    const h = webHikes[i];
    setOpen(true); setTab('randos'); setFollow(false);
    map?.easeTo({ center: [h.lon, h.lat], duration: 600 });
  }

  async function saveIaPassword(p: string) {
    setIaPassword(p);
    await Preferences.set({ key: 'iaPassword', value: p });
  }

  function clearForests() {
    forestsAbort.current?.abort(); setForestsLoading(false);
    setForests([]); setForestFilter(new Set()); if (!trails.length) setFrame(null); setForestsMsg('');
  }

  /** quiet : lancé par 🌲 sur la carte, le menu reste fermé et les messages passent en bandeau. */
  async function searchForests(b: Bbox, quiet = false) {
    if (!quiet) {
      setFraming(false);
      setOpen(true);
      setTab('forets');
    }
    if (forestZoneTooBig(b)) {
      setForestsMsg(`Zone trop grande : zoome ou encadre au plus ${Math.round(MAX_FOREST_DEG * 100)} km de côté environ.`);
      if (quiet) setToast(`🌲 Zone trop grande : zoome pour voir les forêts (${Math.round(MAX_FOREST_DEG * 100)} km de côté au plus).`);
      return;
    }
    if (!quiet) setFrame(b);
    setForests([]); setForestFilter(new Set());
    setForestsMsg('Recherche des forêts dans la carte forestière IGN…');
    if (quiet) setToast('🌲 Recherche des forêts…');
    setForestsLoading(true);
    forestsAbort.current?.abort();
    const ctrl = new AbortController();
    forestsAbort.current = ctrl;
    const t0 = performance.now();
    try {
      const found = await fetchForests(b, ctrl.signal);
      bench('forests-search', { found: found.length, ms: Math.round(performance.now() - t0) });
      setForests(found);
      const n = groupByEssence(found).length;
      setForestsMsg(!found.length ? 'Aucune forêt dans la carte forestière IGN sur cette zone.'
        : `${found.length} massifs, ${n} essence${n > 1 ? 's' : ''}. Touche une essence pour ne voir qu'elle (plusieurs possibles).`
          + (found.length >= 5000 ? ' Zone très boisée : tout n\'a pas pu être chargé, zoome pour être complet.' : ''));
      if (quiet) setToast(!found.length ? '🌲 Aucune forêt dans la carte forestière IGN sur cette zone.'
        : `🌲 ${found.length} massifs, ${n} essences. Touche une forêt pour son essence.`);
    } catch (e) {
      if (!ctrl.signal.aborted) {
        setForestsMsg(`Recherche impossible (pas de réseau ?) : ${(e as Error).message}`);
        if (quiet) setToast(`🌲 Recherche impossible (pas de réseau ?) : ${(e as Error).message}`);
      }
    } finally {
      if (forestsAbort.current === ctrl) setForestsLoading(false);
    }
  }

  /** Choisit ou retire une essence, puis cadre la carte sur les forêts choisies. */
  function toggleEssence(essence: string) {
    const next = new Set(forestFilter);
    if (next.has(essence)) next.delete(essence); else next.add(essence);
    setForestFilter(next);
    if (!map || !next.size) return;
    const b = new maplibregl.LngLatBounds();
    forests.filter((f) => next.has(f.essence)).forEach((f) => f.polygons.forEach((p) => p[0].forEach((c) => b.extend(c))));
    if (b.isEmpty()) return;
    setFollow(false);
    const sheet = document.querySelector('.sheet')?.getBoundingClientRect().height ?? 0;
    const h = map.getContainer().clientHeight;
    map.fitBounds(b, { padding: { top: 140, left: 30, right: 70, bottom: Math.max(20, Math.min(sheet + 20, h - 200)) }, duration: 800, maxZoom: 16 });
  }

  async function selectTrail(t: Trail | null) {
    setSelected(t);
    setElevated(t ? 'loading' : null);
    setFollow(false);
    // La trace violette a son propre menu en bas ; les randos s'ouvrent dans le panneau.
    setTraceMenu(t != null && isMine(t.id));
    if (!t) return;
    if (isMine(t.id)) { setTraceList(null); setOpen(false); } else { setOpen(true); setTab('randos'); }
    const first = t.segments[0][0];
    setTarget({ lon: first.lon, lat: first.lat, label: `Départ de « ${t.name} »` });
    try {
      const el = await elevate(t);
      setSelected((cur) => { if (cur?.id === t.id) setElevated(el); return cur; });
    } catch {
      setSelected((cur) => { if (cur?.id === t.id) setElevated('error'); return cur; });
    }
  }

  function startDrawing() {
    // ✏ pendant le suivi d'une trace : on ouvre le menu de la trace suivie, pas un nouveau tracé (demande de Seb).
    const followed = navId != null ? trails.find((t) => t.id === navId) : null;
    if (followed) {
      setTraceList(null); setOpen(false); setSearching(false);
      if (selected?.id === followed.id) setTraceMenu(true); else void selectTrail(followed);
      return;
    }
    // Nouveau tracé : les traces déjà affichées restent sur la carte (chacune sa couleur).
    setTraceMenu(false); setTraceList(null);
    setDrawing(true); setOnPaths(false); setOpen(false); setSearching(false);
  }

  async function drawDone(line: LonLat[]) {
    setDrawing(false);
    let final = line, used = onPaths;
    if (onPaths) {
      setToast('Calcul du chemin sur les sentiers…');
      try { final = cutSpurs(trimStrayEnds(await routeOnPaths(waypoints(line)), line), line); setToast(''); }
      catch { used = false; setToast('Chemins introuvables (pas de réseau ?) : la ligne dessinée est gardée telle quelle.'); }
    }
    showMine(final, { onPaths: used });
  }

  /** Ajoute une de mes traces (dessinée, enregistrée ou chargée), avec sa propre couleur, et ouvre son menu en bas. */
  function showMine(line: LonLat[], o: { onPaths: boolean; name?: string; savedId?: number | null; kind?: string; pins?: Pin[]; lien?: Trail['lien']; topo?: C2cRoute }) {
    const { id, color } = nextMine(trails);
    const base = drawnTrail(line, o.onPaths, id, color);
    const t: Trail = { ...base, name: o.name ?? base.name, kind: o.kind ?? base.kind, savedId: o.savedId ?? null, pins: o.pins ?? [], lien: o.lien ?? null, topo: o.topo ?? null };
    setTrails((prev) => [t, ...prev]);
    void selectTrail(t);
    return t;
  }

  /**
   * 👥 Une sortie sur la carte (écran 4) ou une trace partagée dans un groupe : ses traces s'ajoutent à mes
   * traces affichées (profil, 🚗 Y aller, ▶ Commencer, 📶 Hors ligne marchent comme pour les miennes).
   */
  function montrerBuddies(x: CarteBuddies) {
    // Messagerie descendue sur la carte (Seb, 27/11) : elle reste ouverte, on montre au-dessus d'elle.
    if (!x.cache) { setBuddies(false); setBuddiesDepart(undefined); }
    setTraceList(null);
    setCarteSortie(x.sortie ? { sortie: x.sortie, traces: x.traces, parler: x.parler } : null);
    setPointBuddy(x.point ? { ...x.point, cache: x.cache } : null);
    setPositionsBuddy(x.positions ?? null);
    if (x.sortie) noterOuvert('sorties', x.sortie.id);
    const pts: LonLat[] = [];
    for (const t of x.traces) {
      const line = t.ligne.map(([lon, lat]) => ({ lon, lat }));
      pts.push(...line);
      const kind = `Partagée par ${t.par.pseudo}`;
      // Elle arrive déjà associée à sa sortie (ou à son groupe).
      const lien = t.sortie ? { groupe: x.sortie?.groupe ?? t.groupe ?? '', sortie: t.sortie } : t.groupe ? { groupe: t.groupe, sortie: null } : null;
      if (!trails.some((y) => isMine(y.id) && y.name === t.nom && y.kind === kind)) showMine(line, { onPaths: false, name: t.nom, kind, lien });
    }
    if (x.sortie) setTraceMenu(false);
    if (map && pts.length) {
      const lons = pts.map((p) => p.lon), lats = pts.map((p) => p.lat);
      map.fitBounds([[Math.min(...lons), Math.min(...lats)], [Math.max(...lons), Math.max(...lats)]], { padding: { top: 70, left: 70, right: 70, bottom: 70 + (x.cache ?? 0) }, maxZoom: 15, duration: 600 });
    }
  }

  // 🥾 Un itinéraire choisi par Bud, touché dans la conversation : sa trace posée sur la carte (Seb, 4/12).
  const poserItineraire = useRef<(r: C2cRoute) => void>(() => undefined);
  poserItineraire.current = (r) => {
    const deja = trails.find((t) => t.topo && cleItineraire(t.topo) === cleItineraire(r));
    if (deja) { void selectTrail(deja); return; }
    (r.src ? fetchOtherSheet(r, [IA_MOT_DE_PASSE_INTEGRE, iaPassword].filter(Boolean).join('\n')) : fetchSheet(r.id)).then((sh) => {
      if (sh.line.length < 2) throw new Error('pas de tracé');
      showMine(sh.line, { onPaths: false, name: sh.title, kind: srcLabel(sh), topo: sh });
      setToast(`« ${sh.title} » ajoutée à tes traces : profil, 🚗 Y aller, ▶ Commencer`);
    }).catch((e) => setToast(`Trace indisponible : ${(e as Error).message}`));
  };
  useEffect(() => {
    const l = (e: Event) => poserItineraire.current((e as CustomEvent<C2cRoute>).detail);
    window.addEventListener(EVENEMENT_ITINERAIRE, l);
    return () => window.removeEventListener(EVENEMENT_ITINERAIRE, l);
  }, []);

  // 👥 Une trace associée à la sortie ouverte (depuis son bandeau, ou par un buddy) : elle s'ajoute à sa carte.
  useEffect(() => {
    if (!carteSortie) return;
    const id = carteSortie.sortie.id;
    const nouvelles = vueBuddies(buddiesEtat).traces.filter((t) => t.sortie === id && !carteSortie.traces.some((y) => y.id === t.id));
    if (!nouvelles.length) return;
    setCarteSortie({ ...carteSortie, traces: [...carteSortie.traces, ...nouvelles] });
    for (const t of nouvelles) {
      // Déjà sur la carte : la mienne, associée depuis son menu.
      if (trails.some((y) => isMine(y.id) && y.name === t.nom && y.lien?.sortie === id)) continue;
      const line = t.ligne.map(([lon, lat]) => ({ lon, lat }));
      showMine(line, { onPaths: false, name: t.nom, kind: `Partagée par ${t.par.pseudo}`, lien: { groupe: carteSortie.sortie.groupe, sortie: id } });
    }
  }, [buddiesEtat]); // eslint-disable-line react-hooks/exhaustive-deps

  /** 📥 Ouvrir un ou plusieurs fichiers GPX, KML ou GeoJSON du téléphone : ils vont dans 📂 Mes traces. */
  async function openTraceFile() {
    setDrawing(false); setTraceList(null);
    try {
      const files = await pickTraceFiles();
      if (files.length) await loadTraceFiles(files);
    } catch (e) {
      setToast(`Fichier illisible : ${(e as Error).message}`);
    }
  }

  /** 📁 Reprendre tout le dossier Téléchargements/Mountain Buddies d'un coup (Seb, 27/11). */
  async function openTraceFolder() {
    setDrawing(false); setTraceList(null);
    try {
      const files = await pickTraceFolder();
      if (files.length) await loadTraceFiles(files);
      else setToast('Aucune trace dans ce dossier');
    } catch (e) {
      setToast(`Dossier illisible : ${(e as Error).message}`);
    }
  }

  /**
   * Fichiers de trace (choisis ici, ou ouverts depuis une autre appli) : rangés dans 📂 Mes traces (Seb, 27/11).
   * Un seul : affiché sur la carte. Plusieurs : la liste Mes traces s'ouvre.
   */
  async function loadTraceFiles(files: { name?: string; text?: string; error?: string }[]) {
    setDrawing(false); setTraceList(null);
    const ok: { name: string; line: LonLat[] }[] = [];
    const bad: string[] = [];
    for (const f of files) {
      try {
        if (f.error || f.text == null) throw new Error(f.error ?? 'vide');
        ok.push(parseTraceFile(f.text, f.name ?? ''));
      } catch (e) {
        bad.push(`${f.name || 'fichier'} (${(e as Error).message})`);
      }
    }
    const pasLues = bad.length ? ` · illisible : ${bad.join(', ')}` : '';
    if (!ok.length) { setToast(`Fichier illisible : ${bad.join(', ')}`); return; }
    try {
      const r = await importTraces(ok);
      if (r.added.length === 1) {
        const st = r.added[0];
        const shown = trails.find((x) => isMine(x.id) && x.savedId === st.id)
          ?? showMine(traceLine(st), { onPaths: false, name: st.name, savedId: st.id, kind: `Fichier ${files[0].name || 'chargé'}` });
        setToast(`📥 « ${st.name} » dans 📂 Mes traces : 🚗 Y aller pour s'y rendre, ▶ Commencer la trace sur place${pasLues}`);
        // On propose tout de suite les cartes autour de la trace, pour partir tranquille sans réseau.
        void downloadTrace(shown, true);
      } else {
        setTraceList(r.all);
        const deja = r.added.length - r.fresh;
        setToast(`📥 ${r.fresh} trace${r.fresh > 1 ? 's' : ''} ajoutée${r.fresh > 1 ? 's' : ''} à 📂 Mes traces${deja ? ` (${deja} déjà là)` : ''}${pasLues}`);
      }
    } catch (e) {
      setToast(`Ajout impossible : ${(e as Error).message}`);
    }
  }

  async function openTraceList() {
    setDrawing(false); setTraceMenu(false); setOpen(false);
    const list = await listTraces();
    setTraceList(list);
    // Traces sauvegardées avant les fichiers GPX : on les écrit dans Téléchargements/Mountain Buddies.
    for (const st of list) if (!st.fichier) void writeTraceFile(st, false);
  }

  function loadTrace(st: SavedTrace) {
    setTraceList(null);
    // Déjà affichée : on la sélectionne simplement.
    const shown = trails.find((x) => isMine(x.id) && x.savedId === st.id);
    if (shown) { void selectTrail(shown); return; }
    showMine(traceLine(st), { onPaths: st.onPaths, name: st.name, savedId: st.id, pins: readPins(st.pins), lien: readLien(st.lien) });
  }

  /**
   * ✏ / 📍 Une de mes traces change (forme ou points) : sur la carte tout de suite, et dans 📂 Mes traces si
   * elle y est enregistrée (son fichier GPX suit la nouvelle forme).
   */
  function changeMine(id: number, patch: { line?: LonLat[]; pins?: Pin[]; lien?: Trail['lien'] }) {
    const cur = trails.find((x) => x.id === id);
    if (!cur) return;
    const t: Trail = { ...cur, ...(patch.line ? { segments: [patch.line], distanceM: lineLengthM(patch.line) } : {}), ...(patch.pins ? { pins: patch.pins } : {}),
      ...('lien' in patch ? { lien: patch.lien ?? null } : {}) };
    setTrails((prev) => prev.map((x) => (x.id === id ? t : x)));
    setSelected((s) => (s?.id === id ? t : s));
    if (t.savedId != null) void updateTrace(t.savedId, t.segments.flat(), t.pins ?? [], t.lien ?? null).then((st) => { if (st && patch.line) void writeTraceFile(st); if (st && 'lien' in patch) envoyerNote(st); });
  }

  /** ✏ Renommer une trace enregistrée (📂 Mes traces, ou le panneau « Modifier »). */
  async function renameSaved(t: SavedTrace, name: string) {
    // Le fichier GPX porte le nom de la trace : on enlève l'ancien et on écrit le nouveau.
    void removeTraceFile(t);
    const st = await renameTrace(t.id, name);
    if (st) void writeTraceFile(st);
    setTrails((prev) => prev.map((x) => (x.savedId === t.id ? { ...x, name } : x)));
    setSelected((cur) => (cur?.savedId === t.id ? { ...cur, name } : cur));
  }

  /** Nom d'une de mes traces, depuis le panneau « Modifier » (Seb, 3/12) : pas encore enregistrée, seul l'écran change. */
  async function renameMine(id: number, name: string) {
    const cur = trails.find((x) => x.id === id);
    if (!cur) return;
    const st = cur.savedId != null ? (await listTraces()).find((x) => x.id === cur.savedId) : undefined;
    if (st) return renameSaved(st, name);
    setTrails((prev) => prev.map((x) => (x.id === id ? { ...x, name } : x)));
    setSelected((s) => (s?.id === id ? { ...s, name } : s));
  }

  async function saveDrawn() {
    if (!selected || !isMine(selected.id)) return;
    const name = window.prompt('Nom de la trace', defaultTraceName())?.trim();
    if (name == null) return;
    try {
      const st = await saveTrace(name || defaultTraceName(), selected.segments.flat(), selected.onPaths ?? false, selected.pins ?? [], selected.lien ?? null);
      void writeTraceFile(st);
      const t = { ...selected, name: st.name, savedId: st.id };
      setSelected(t);
      setTrails((prev) => prev.map((x) => (x.id === t.id ? t : x)));
      setToast(`💾 Trace « ${st.name} » enregistrée sur le téléphone`);
    } catch (e) {
      setToast(`Enregistrement impossible : ${(e as Error).message}`);
    }
  }

  /** ⬚ Effacer ce que le rectangle a pris : les traces quittent la carte (celles enregistrées restent dans
   *  📂 Mes traces), les épingles sont enlevées. Rend de quoi tout remettre (↶ Annuler). */
  function effacerPrise(p: Prise): () => void {
    const avant = trails;
    const pins = new Map<number, Pin[]>();
    for (const { id, i } of p.pins) {
      const t = trails.find((x) => x.id === id);
      if (!t) continue;
      if (!pins.has(id)) pins.set(id, (t.pins ?? []).slice());
      pins.get(id)![i] = null as unknown as Pin;
    }
    for (const [id, l] of pins) changeMine(id, { pins: l.filter(Boolean) });
    setTrails((prev) => prev.filter((x) => !p.traces.includes(x.id)).map((x) => (pins.has(x.id) ? { ...x, pins: pins.get(x.id)!.filter(Boolean) } : x)));
    if (navId != null && p.traces.includes(navId)) setNavId(null);
    if (selected && p.traces.includes(selected.id)) void selectTrail(null);
    setPinEdit(null);
    return () => {
      setTrails((prev) => [...avant.filter((x) => p.traces.includes(x.id)), ...prev.map((x) => avant.find((y) => y.id === x.id) ?? x)]);
      for (const id of pins.keys()) { const t = avant.find((x) => x.id === id); if (t?.savedId != null) void updateTrace(t.savedId, t.segments.flat(), t.pins ?? [], t.lien ?? null); }
    };
  }

  /** 🗑 Supprimer : la trace quitte la carte (une trace enregistrée reste dans 📂 Mes traces). */
  function deleteDrawn() {
    const id = selected?.id;
    setTrails((prev) => prev.filter((x) => x.id !== id));
    if (navId === id) setNavId(null);
    void selectTrail(null);
  }

  /** ▶ Commencer la trace : GPS en suivi (bouton ◎), bandeau « reste … / hors trace », et le parcours réel
   *  s'enregistre et se dessine en rouge au fur et à mesure. */
  function startNav() {
    if (!selected) return;
    setNavId(selected.id); setNavPos(null); setTraceMenu(false); setFollow(true);
    gpsOn();
    void startTraceRecording();
  }

  /** Enregistrement du parcours réel lancé par ▶ Commencer (arrêté avec la trace). */
  const recByTrace = useRef(false);
  async function startTraceRecording() {
    if (recording) return;
    recByTrace.current = true;
    await startRecording();
  }
  // ⏹ Arrêter la trace : on arrête aussi l'enregistrement qu'elle avait lancé, et on propose de garder le parcours réel.
  const navName = useRef<string | null>(null);
  useEffect(() => { if (navId != null) navName.current = trails.find((t) => t.id === navId)?.name ?? null; }, [navId, trails]);
  useEffect(() => {
    if (navId == null && !freeRec && recByTrace.current && recording) {
      recByTrace.current = false;
      const pts = recorder.current.points.map((p) => ({ lon: p.lon, lat: p.lat }));
      const base = navName.current;
      const name = base ? `${base} (${defaultTraceName().replace('Tracé du ', 'parcours du ')})` : defaultTraceName().replace('Tracé', 'Trace');
      void stopRecording().then(async () => {
        const st = await offerSave(pts, name);
        await clearRecorded();
        await apresTrace(st);
        if (st) showMine(pts, { onPaths: false, name: st.name, savedId: st.id, kind: 'Parcours enregistré au GPS', pins: readPins(st.pins) });
      });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navId]);

  /** ⏹ Fin d'une trace commencée : « Sauvegarder la trace ? » avec un nom proposé, modifiable (Annuler : pas gardée). */
  async function offerSave(line: LonLat[], name: string, pins: Pin[] = epinglesTrace.current): Promise<SavedTrace | null> {
    if (line.length < 2) { setToast('Trace trop courte : rien à garder.'); return null; }
    const n = window.prompt('⏹ Trace terminée. La sauvegarder ? Nom :', name)?.trim();
    if (n == null) { setToast('Trace non sauvegardée'); return null; }
    try {
      const st = await saveTrace(n || name, line, false, pins);
      const path = await writeTraceFile(st);
      setToast(`💾 Trace « ${st.name} » sauvegardée (📂 Mes traces${path ? ` et ${path}` : ''})`);
      return st;
    } catch (e) {
      setToast(`Sauvegarde impossible : ${(e as Error).message}`);
      return null;
    }
  }

  /** ▶ Commencer (menu ✏) : nouvelle trace sans parcours prévu, dessinée au fur et à mesure. */
  const [freeRec, setFreeRec] = useState(false);
  async function startFree() {
    setDrawing(false); setTraceList(null); setTraceMenu(false); setFollow(true);
    gpsOn();
    if (recording) await stopRecording();
    recByTrace.current = true;
    setFreeRec(true);
    await startRecording();
  }
  /** ⏹ : le parcours enregistré devient une de mes traces (💾 pour la garder). */
  async function stopFree() {
    setFreeRec(false); recByTrace.current = false;
    const pins = epinglesTrace.current;
    const pts = [...recorder.current.points];
    await stopRecording();
    await clearRecorded();
    if (pts.length < 2) { setToast('Trace trop courte : rien à garder.'); return; }
    const line = pts.map((p) => ({ lon: p.lon, lat: p.lat }));
    const name = defaultTraceName().replace('Tracé', 'Trace');
    const st = await offerSave(line, name, pins);
    showMine(line, { onPaths: false, name: st?.name ?? name, savedId: st?.id ?? null, kind: 'Parcours enregistré au GPS', pins });
    await apresTrace(st);
  }

  const geoState = () => (geo as unknown as { _watchState?: string } | null)?._watchState ?? 'OFF';
  function gpsOn() { const st = geoState(); if (geo && (st === 'OFF' || st === 'BACKGROUND')) void geo.trigger(); }

  useEffect(() => { if (shownLoaded.current) void saveShown(trails, navId, navPaused); }, [trails, navId, navPaused]);
  // Appli rouverte pendant un suivi : il reprend dès que le GPS de la carte est prêt.
  useEffect(() => {
    if (!pendingNav || !geo || !trails.some((t) => t.id === pendingNav.id)) return;
    setNavIdState(pendingNav.id); setNavPaused(pendingNav.paused); setNavPos(null);
    if (!pendingNav.paused) { setFollow(true); gpsOn(); }
    setPendingNav(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingNav, geo, trails]);

  /** ⏸ Pause du suivi : on coupe le GPS (batterie) et l'enregistrement ; ▶ les relance, sur la même trace. */
  function pauseNav() {
    setNavPaused(true); setNavPos(null);
    for (let i = 0; i < 2 && geo && geoState() !== 'OFF'; i++) void geo.trigger();
    if (recByTrace.current) void pauseRecording();
  }
  function resumeNav() { setNavPaused(false); setFollow(true); gpsOn(); if (recByTrace.current) void resumeRecording(); }

  async function exportTrail() {
    if (!selected) return;
    const segs = elevated && typeof elevated === 'object' ? elevated.segments : selected.segments;
    try {
      setStatus(`GPX enregistré : ${await saveGpxFile(selected.name, trailToGpx(selected, segs))}`);
    } catch (e) {
      setStatus(`Export impossible : ${(e as Error).message}`);
    }
  }

  // Menu d'une de mes traces : coche ✓ si ses cartes sont déjà sur le téléphone.
  useEffect(() => {
    if (!selected || !isMine(selected.id) || downloading) return;
    let live = true;
    const t = selected;
    void traceOfflineReady(t).then((ok) => {
      if (live) setTraceOffline((cur) => (cur?.id === t.id && !ok ? cur : ok ? { id: t.id, msg: '✓ Cartes et relief disponibles hors ligne autour de cette trace.' } : null));
    });
    return () => { live = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.id, baseLayer]);

  // 📥 Fichier ouvert depuis une autre appli (Gmail, Fichiers…) : chargé comme « Ouvrir un fichier ».
  const loadTraceRef = useRef(loadTraceFiles);
  loadTraceRef.current = loadTraceFiles;
  useEffect(() => onTraceFileOpened((r) => { void loadTraceRef.current([r]); }), []);

  // 🧭 Position suivie : bouton ◎ (GeolocateControl) ou enregistrement en cours.
  useEffect(() => {
    if (!geo || navId == null || navPaused) return;
    const on = (e: { coords: GeolocationCoordinates }) => setNavPos({ lon: e.coords.longitude, lat: e.coords.latitude, acc: e.coords.accuracy });
    geo.on('geolocate', on);
    return () => { geo.off('geolocate', on); };
  }, [geo, navId, navPaused]);
  useEffect(() => { if (navId != null && !navPaused && position) setNavPos({ lon: position.lon, lat: position.lat, acc: position.accuracy ?? 0 }); }, [position, navId, navPaused]);
  const navTrail = navId == null ? null : trails.find((t) => t.id === navId) ?? null;
  useEffect(() => { if (navId != null && !trails.some((t) => t.id === navId)) setNavId(null); }, [trails, navId]);
  const nav = useMemo(() => (navTrail && navPos
    ? navState(navTrail.segments.flat(), navPos, selected?.id === navTrail.id ? profile : null) : null), [navTrail, navPos, selected, profile]);
  // Une vibration quand on sort de la trace (pas à chaque position).
  const wasOff = useRef(false);

  // ⑂ Carrefours de la trace suivie : gardés sur le téléphone (📶 Hors ligne), sinon cherchés dans OpenStreetMap.
  useEffect(() => {
    if (!navTrail || junctions.id === navTrail.id) return;
    const t = navTrail;
    setJunctions({ id: t.id, pts: null });
    void junctionsFor(t.segments.flat()).then((pts) => setJunctions((cur) => (cur.id === t.id ? { id: t.id, pts } : cur)))
      .catch(() => {
        setJunctions((cur) => (cur.id === t.id ? { id: t.id, pts: [] } : cur));
        if (junctionWake) setToast('Carrefours introuvables sans réseau : l’écran se rallumera seulement si tu quittes la trace. Fais 📶 Hors ligne avant de partir.');
      });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navTrail?.id]);
  // Service natif pendant le suivi : GPS qui continue écran éteint, vibration hors trace ; avec ⑂, écran rallumé
  // avant les carrefours et hors trace (Android).
  const wakeOn = navTrail != null && !navPaused && junctions.id === navTrail.id && junctions.pts != null;
  useEffect(() => {
    if (!wakeOn || !navTrail) return;
    void startTraceWake(navTrail.segments.flat(), junctions.pts ?? [], junctionWake, offVibrate).catch((e) => setToast(`Écran aux carrefours impossible : ${(e as Error).message}`));
    return () => { void stopTraceWake().catch(() => {}); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wakeOn, navTrail?.id, junctions, junctionWake, offVibrate]);
  // ⑂ Double tap sur la carte pendant une trace (suivie ou commencée) : l'écran s'éteint vraiment, pour la batterie
  // (Seb, 5/12) ; un double tap écran éteint le rallume sur l'appli. Le double tap ne zoome donc plus pendant une trace.
  const traceEnCours = (navTrail != null || freeRec) && !navPaused;
  const [dtOn, setDtOn] = useState(doubleTapEnabled);
  useEffect(() => { const f = () => setDtOn(doubleTapEnabled()); window.addEventListener(DOUBLE_TAP_CHANGE, f); return () => window.removeEventListener(DOUBLE_TAP_CHANGE, f); }, []);
  useEffect(() => {
    if (!map || !traceEnCours || !dtOn || !traceWakeAvailable()) return;
    map.doubleClickZoom.disable();
    const zone = map.getCanvasContainer();
    let avant = { t: 0, x: 0, y: 0 }, debut = { t: 0, x: 0, y: 0 }, doigts = 0;
    const down = (e: PointerEvent) => { doigts++; debut = { t: e.timeStamp, x: e.clientX, y: e.clientY }; };
    const up = (e: PointerEvent) => {
      const plusieurs = doigts > 1; doigts = Math.max(0, doigts - 1);
      // Un appui court, sans glisser, d'un seul doigt.
      if (plusieurs || e.timeStamp - debut.t > 250 || Math.hypot(e.clientX - debut.x, e.clientY - debut.y) > 15) { avant = { t: 0, x: 0, y: 0 }; return; }
      if (e.timeStamp - avant.t < 350 && Math.hypot(e.clientX - avant.x, e.clientY - avant.y) < 40) {
        avant = { t: 0, x: 0, y: 0 };
        void eteindreEcran().then((r) => { if (r.demande) setToast('Autorise « verrouiller l’écran » : ensuite, un double tap sur la carte éteint l’écran pendant une trace.'); })
          .catch((err) => setToast(`Écran non éteint : ${(err as Error).message}`));
        return;
      }
      avant = { t: e.timeStamp, x: e.clientX, y: e.clientY };
    };
    const annule = () => { doigts = 0; };
    zone.addEventListener('pointerdown', down);
    zone.addEventListener('pointerup', up);
    zone.addEventListener('pointercancel', annule);
    return () => {
      map.doubleClickZoom.enable();
      zone.removeEventListener('pointerdown', down);
      zone.removeEventListener('pointerup', up);
      zone.removeEventListener('pointercancel', annule);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, traceEnCours, dtOn]);
  // Nouvelle trace (✏ ▶ Commencer) : même service, sans trace prévue, pour passer devant l'écran de verrouillage.
  useEffect(() => {
    if (!freeRec || navPaused) return;
    void startTraceWake([], [], false, false).catch(() => {});
    return () => { void stopTraceWake().catch(() => {}); };
  }, [freeRec, navPaused]);
  const alongs = useMemo(() => (navTrail && junctions.id === navTrail.id && junctions.pts?.length
    ? junctionAlongs(navTrail.segments.flat(), junctions.pts) : []), [navTrail, junctions]);
  const nextJunction = nav ? nextJunctionM(alongs, nav.alongM) : null;
  useEffect(() => {
    const off = nav != null && nav.offM > OFF_TRACK_M + (navPos?.acc ?? 0) / 2;
    // Avec le service natif (Android), c'est lui qui vibre, même écran éteint.
    if (off && !wasOff.current && offVibrate && !(wakeOn && traceWakeAvailable())) try { navigator.vibrate?.([200, 100, 200]); } catch { /* ignoré */ }
    wasOff.current = off;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nav, navPos]);

  const stats = computeStats(recorded);
  const rien = () => undefined;
  // Chez celui qui suit : sa trace s'ouvre dans le menu de trace (pas dans le panneau des randos), ses cases cochées.
  useEffect(() => {
    if (!menuSuivi || selected?.id !== ID_PROFIL) return;
    setOpen(false); setDrawnSlopes(menuSuivi.pente); setDrawnProfile(menuSuivi.profil);
  }, [menuSuivi?.pente, menuSuivi?.profil, selected?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // 🗺 Montrer ma carte : ma trace en cours d'enregistrement part avec les autres (mise à jour tous les 20 points).
  const recordedPas = Math.floor(recorded.length / 20);
  const tracesMontrees = useMemo(() => (recorded.length < 2 ? trails : [...trails, {
    id: -9e12, name: 'Trace en cours', kind: '', rank: 0, color: '#d6336c', distanceM: 0, segments: [recorded.map((p) => ({ lon: p.lon, lat: p.lat }))],
  }]), [trails, recordedPas]); // eslint-disable-line react-hooks/exhaustive-deps
  const avgTile = metrics.tilesFromDisk + metrics.tilesFromNetwork ? metrics.tileLoadTotalMs / (metrics.tilesFromDisk + metrics.tilesFromNetwork) : 0;

  return (
    <div className={`app ${nature ? 'nature' : ''}`}>
      <MapView baseLayer={baseLayer} showSlopes={showSlopes} soleil={showSoleil && !pays ? { mesure: mesureSoleil, mois: moisSoleil } : null} showDrones={showDrones} droneZones={droneZones} onDroneZone={setToast}
        offlineCover={(open && tab === 'horsligne') || (framing && framingFor === 'horsligne') ? cover : null}
        offlineLayer={offlineLayer} recorded={recorded} imported={imported}
        position={position} follow={follow && camBench !== 'running'} visible={visible}
        onMapReady={setMap} onGeolocate={setGeo} onTilt={setTilted} trails={invitees.length ? [...trails, ...invitees] : trails} selectedTrail={selected} frame={frame}
        onTrailClick={(id, at) => {
          // Toucher le tracé déjà ouvert : pente à cet endroit ; sinon, ouvrir cette rando.
          if (isMine(id) && selected?.id === id) { if (profile) setProfCursor(nearestD(profile, at.lon, at.lat)); setTraceList(null); setTraceMenu(true); return; }
          if (selected?.id === id && profile) { setProfCursor(nearestD(profile, at.lon, at.lat)); setOpen(true); return; }
          void selectTrail(trails.find((t) => t.id === id) ?? invitees.find((t) => t.id === id) ?? null);
        }}
        slopeTags={slopeTags} wayLines={wayLines}
        c2cPoints={c2c ? c2cVus : []} c2cLines={c2c && c2cMap ? c2cLines.filter((l) => c2cVus.some((r) => r.id === l.id)) : []} c2cSeuils={seuilsKm(activity)}
        onC2cClick={(id) => {
          // Toucher un tracé trouvé le choisit comme une de mes traces (Seb, 2/12) : son menu s'ouvre (profil, 🚗 Y aller,
          // ▶ Commencer, 📶 Hors ligne), les autres tracés trouvés restent. Sans tracé, sa fiche s'ouvre comme avant.
          const line = c2cLines.find((l) => l.id === id)?.line, r = c2cRoutes.find((x) => x.id === id);
          if (!line || !r) { setC2cMap(false); setC2cPick({ id }); return; }
          const mine = trails.find((t) => t.id === c2cMine.current.get(id));
          if (mine) { void selectTrail(mine); return; }
          c2cMine.current.set(id, showMine(line, { onPaths: false, name: r.title, kind: srcLabel(r), topo: r }).id);
        }}
        cursor={profile && profCursor != null ? pointAt(profile, profCursor) : null}
        webHikes={webHikes} selectedHike={hikeSel} onHikeClick={selectHike}
        forests={forests} forestFilter={forestFilter}
        travelRoutes={travelRoutes} travelSel={travelSel} onTravelClick={setTravelSel}
        skiOutings={skiOutings} skiSel={skiSel}
        // Appui sur une sortie (point, étiquette ou parking) : on la choisit et on ouvre sa fiche texte.
        onSkiClick={(i) => setSkiSel(i)}
        onSkiClear={() => { setSkiSel(null); setTopoSel(null); }}
        topos={topos} topoSel={topoSel} onTopoClick={setTopoSel}
        onTopoOpen={(i) => { setTopoSel(i); const t = topos[i]; if (t) setTopoSheet(t); }}
        onSkiOpen={(i) => { setSkiSel(i); const o = skiOutings[i]; if (o) setSkiSheet(rowOf(o)); }}
        onForestClick={(f) => setToast(`🌲 ${f.essence}${f.type && f.type !== f.essence ? ` · ${f.type}` : ''} · ${formatHa(f.ha)}`)} />
      {map && <ScaleBar map={map} top={10} />}
      {drawing && map && <DrawOverlay map={map} onPaths={onPaths} setOnPaths={setOnPaths} onSelect={setSelection} onTrait={envoyerTrait}
        onDone={(l) => void drawDone(l)} onCancel={() => setDrawing(false)} onLoad={() => void openTraceList()} onStart={() => void startFree()}
        rec={freeRec ? { paused: navPaused,
          onPause: () => { setNavPaused(true); void pauseRecording(); setDrawing(false); },
          onResume: () => { setNavPaused(false); setFollow(true); gpsOn(); void resumeRecording(); setDrawing(false); },
          onStop: () => { setNavPaused(false); setDrawing(false); void stopFree(); } } : null} />}
      {navTrail && !drawing && <NavBar trail={navTrail} state={nav} waiting={!navPos} paused={navPaused} nextJunctionM={nextJunction} onOpen={startDrawing} />}
      {survolTrail && map && (
        <Survol map={map} trail={survolTrail} reduit={!survolOuvert || selected?.id !== survolTrail.id}
          onFilm={(enCours) => setFilmTrail(enCours ? survolTrail : null)}
          onOuvrir={() => { if (selected?.id !== survolTrail.id) void selectTrail(survolTrail); else setTraceMenu(true); setSurvol(true); }}
          sortie={(survolTrail.lien?.sortie && vueBuddies(buddiesEtat).sorties.find((x) => x.id === survolTrail.lien?.sortie)) || (carteSortie?.sortie ?? null)} sorties={lireBuddies().sorties} onClose={() => setSurvol(false)} onToast={setToast} />
      )}
      {modifier && !survol && traceMenu && selected && isMine(selected.id) && !drawing && map && (
        <TraceEdit key={selected.id} map={map} trail={selected} onToast={setToast}
          onLine={(l) => { setElevated(null); changeMine(selected.id, { line: l }); }}
          onBack={() => { setModifier(false); void selectTrail(selected); }}
          lien={selected.lien ? nomLien(selected.lien, vueBuddies(buddiesEtat).sorties, groupesBuddies(buddiesEtat)) : null}
          onAssocier={() => setAssocier(true)} onRename={(n) => void renameMine(selected.id, n)} />
      )}
      {map && selected && !survol && <TraceOfflineBadge map={map} trail={selected} have={tilesHave} owned={ownedAll} onAdd={() => void downloadTrace(selected)} />}
      {map && selection && <SelectBox map={map} depart={selection} trails={trails.filter((t) => isMine(t.id))}
        onFin={() => setSelection(null)} onEffacer={effacerPrise}
        offline={showOffline ? { saved: savedAll.filter((t) => !hiddenTr.has(t.id)), owned, squaresBytes, avg: owned.size ? ownedBytes / owned.size : 0,
          onDeleteTraces: deleteSaved, onDeleteSquares: deleteSquares, onDownload: (sq) => void downloadSquares(sq), onPlace: () => setPlaceOuverte(true) } : undefined} />}
      {map && recording && !triTrace && <PointsPhotos map={map} photos={deLaTrace(photosTraces, null)} />}
      {bandeauTri && !triTrace && <BandeauATrier n={deLaTrace(photosTraces, bandeauTri.id).length} nom={bandeauTri.name}
        onTrier={() => { setTriTrace(bandeauTri); setBandeauTri(null); }} onPlusTard={() => setBandeauTri(null)} />}
      {sommets && <SommetsCamera position={position} onClose={() => setSommets(false)}
        onShowOnMap={(lon, lat) => { setSommets(false); map?.flyTo({ center: [lon, lat], zoom: Math.max(map.getZoom(), 14) }); }} />}
      {parcoursANoter && <NoterParcours nom={parcoursANoter.name} sousTitre={new Date(parcoursANoter.id).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })}
        avant={parcoursANoter.note} onFermer={() => setParcoursANoter(null)} onToast={setToast}
        onGarder={(n, mot) => { const id = parcoursANoter.id; setParcoursANoter(null); void garderNote(id, n, mot).then(() => { setToast('⭐ Note gardée'); if (traceList) void listTraces().then(setTraceList); }); }} />}
      {triTrace && <TriPhotos trace={triTrace} map={map} onFermer={() => setTriTrace(null)} onToast={setToast} />}
      {map && <PinLayer map={map} trails={trails.filter((t) => isMine(t.id) && t.pins?.length || t.id === selected?.id)}
        pique={pique && traceMenu && !modifier && !survol} targetId={traceMenu && selected && isMine(selected.id) ? selected.id : null}
        editing={pinEdit} onEditing={setPinEdit} onPins={(id, pins) => changeMine(id, { pins })}
        onSelect={(id, i) => {
          // Épingle touchée : sa trace s'ouvre (si besoin) et le champ de son mot apparaît dans le menu.
          const t = trails.find((x) => x.id === id);
          if (!t) return;
          if (selected?.id !== id) void selectTrail(t); else { setTraceList(null); setTraceMenu(true); }
          setModifier(false); setPique(false); setPinEdit({ id, i });
        }} />}
      {!survol && !modifier && traceMenu && selected && isMine(selected.id) && !drawing && (
        <TraceMenu trail={selected} onFilm={() => { if (filmTrail && filmTrail.id !== selected.id) { setToast('Un film est déjà en cours : attends qu\u2019il soit prêt'); return; } setShowShade(false); setSurvol(true); }}
          onEdit={() => { setPique(false); setPinEdit(null); setModifier(true); }}
          lien={selected.lien ? nomLien(selected.lien, vueBuddies(buddiesEtat).sorties, groupesBuddies(buddiesEtat)) : null}
          onAssocier={() => setAssocier(true)}
          pique={pique} onPique={() => { setPinEdit(null); setPique((v) => !v); }}
          pin={pinEdit?.id === selected.id ? selected.pins?.[pinEdit.i] ?? null : null}
          onPinText={(txt) => { if (pinEdit) changeMine(pinEdit.id, { pins: (selected.pins ?? []).map((p, i) => (i === pinEdit.i ? { ...p, txt, vu: true } : p)) }); }}
          onPinDone={() => setPinEdit(null)}
          onPinDelete={() => { if (pinEdit) changeMine(pinEdit.id, { pins: (selected.pins ?? []).filter((_, i) => i !== pinEdit.i) }); setPinEdit(null); }}
          elevated={elevated} slopes={drawnSlopes} onSlopes={setDrawnSlopes}
          showProfile={drawnProfile} onShowProfile={setDrawnProfile} cursor={profCursor} onCursor={setProfCursor}
          savedId={selected.savedId ?? null} onSave={() => void saveDrawn()} onDelete={deleteDrawn} onClose={() => setTraceMenu(false)}
          onShare={() => {
            const st = { id: 0, name: selected.name, onPaths: false, line: selected.segments.flat().map((p) => [p.lon, p.lat] as [number, number]) };
            setPartage({ nom: st.name, ligne: st.line, ailleurs: () => void shareTrace(st).catch((e) => setToast(`Partage impossible : ${(e as Error).message}`)) });
          }}
          navigating={navId === selected.id} onNavigate={startNav} onStopNav={() => { setNavId(null); setTraceMenu(false); if (selected.topo) setANoter(selected.topo); }}
          paused={navPaused} onPause={pauseNav} onResume={resumeNav}
          offline={traceOffline?.id === selected.id ? traceOffline.msg + (downloading && progress ? ` ${progress.done + progress.failed}/${progress.total}` : '')
            : traceHL === 'complete' ? 'Hors ligne : complète' : traceHL === 'partie' ? 'Hors ligne : en partie' : null}
          onOffline={() => void downloadTrace(selected)}
          onGo={() => { const p = selected.segments[0][0]; openDirections(p.lat, p.lon); }}
          onTopo={selected.topo ? () => setTopoTrace(selected.topo ?? null) : undefined}
          vtt={vtt} ways={activity !== 'ski'} wayTypes={wayTypesOn} onWayTypes={setWayTypesOn} runs={selRuns} />
      )}
      {/* 🗺 Le menu de la trace de celui que je suis, en lecture seule, avec ses cases (Seb, 5/12). */}
      {menuSuivi && selected?.id === ID_PROFIL && !drawing && (
        <TraceMenu vu trail={selected} elevated={elevated} onFilm={rien} onEdit={rien} lien={null} onAssocier={rien} pique={false} onPique={rien}
          pin={null} onPinText={rien} onPinDone={rien} onPinDelete={rien} slopes={menuSuivi.pente} onSlopes={rien}
          showProfile={menuSuivi.profil} onShowProfile={rien} cursor={profCursor} onCursor={setProfCursor} savedId={null} onSave={rien} onDelete={rien}
          onShare={rien} onClose={rien} navigating={false} onNavigate={rien} onStopNav={rien} paused={false} onPause={rien} onResume={rien}
          offline={null} onOffline={rien} onGo={rien} vtt={vtt} ways={activity !== 'ski'} wayTypes={wayTypesOn} onWayTypes={rien} runs={selRuns} />
      )}
      {traceList && !drawing && (
        <TraceList traces={traceList} onPick={loadTrace} aTrier={aTrier(photosTraces)} recentes={Capacitor.isNativePlatform() && faconPhoto() === 'telephone'} onTrier={(t) => { setTraceList(null); loadTrace(t); setTriTrace(t); }} onNoter={setParcoursANoter} onClose={() => setTraceList(null)} onFile={() => void openTraceFile()} onFolder={() => void openTraceFolder()}
          onChanged={() => void listTraces().then(setTraceList)}
          onShare={(t) => setPartage({ nom: t.name, ligne: t.line, ailleurs: () => void shareTrace(t).catch((e) => setToast(`Partage impossible : ${(e as Error).message}`)) })}
          onRename={(t, name) => void renameSaved(t, name).then(listTraces).then(setTraceList)}
          onDelete={(t) => {
            if (!window.confirm(`Effacer « ${t.name} » du téléphone ?`)) return;
            void removeTraceFile(t);
            void oublierTrace(t.id);
            void deleteTrace(t.id).then(listTraces).then(setTraceList);
            setTrails((prev) => prev.map((x) => (x.savedId === t.id ? { ...x, savedId: null } : x)));
            setSelected((cur) => (cur?.savedId === t.id ? { ...cur, savedId: null } : cur));
          }} />
      )}
      {!framing && !drawing && <QuickButtons photosEnCours={recording ? deLaTrace(photosTraces, null).length : 0}
        onPhoto={recording ? () => void prendrePhoto() : undefined} onFermer={carteSortie && !buddies ? retourSortie : undefined} geo={geo} onToast={setToast} onDraw={map ? startDrawing : undefined}
        onSearch={() => { setNature(false); setSearching(true); }}
        onCarte={partagerCarte} carteOn={!!appel?.jeMontre}
        // Ma position sous la loupe (Seb, 28/11) : allumée, un appui l'éteint ; éteinte, on choisit à qui la montrer.
        positionOn={mesEpingles(buddiesEtat).length > 0}
        onPosition={() => (mesEpingles(buddiesEtat).length ? void basculerPosition(buddiesEtat, { cibles: [], nom: '' }, setToast) : setPositionQui(true))}
        voitureOn={!!maVoiture(buddiesEtat)} onVoiture={() => { if (maVoiture(buddiesEtat)) void basculerVoiture(setToast); else setGarer(true); }}
        onEpingle={() => setPoserEpingle(true)}
        onBaseLayer={() => {
          // Fond de carte : Carte auto → SCAN 25 → Plan IGN → …
          const next = fonds[(fonds.indexOf(baseLayer) + 1) % fonds.length];
          setBaseLayer(next); setToast(`Fond de carte : ${BASE_MODES[next]}`);
        }}
        pays={pays} fonds={fonds} baseLayer={baseLayer} onPickBaseLayer={(m) => { setBaseLayer(m); setToast(`Fond de carte : ${BASE_MODES[m]}`); }}
        slopes={showSlopes} onSlopes={(on) => { setShowSlopes(on); if (on) setLegendePentes(true); }} drones={showDrones} onDrones={setShowDrones} onSommets={() => setSommets(true)} offline={showOffline} onOffline={toggleOffline} shade={showShade} onShade={setShowShade} soleil={showSoleil} onSoleil={setShowSoleil}
        tilted={tilted} onTilt3d={() => map?.easeTo({ pitch: 60, duration: 900 })} onFlat={() => map?.easeTo({ pitch: 0, bearing: 0, duration: 700 })}
        forests={forests.length > 0 || forestsLoading} onForests={() => {
          // 🌲 : forêts de la zone affichée sans ouvrir le menu ; un 2e appui les efface.
          if (forests.length > 0 || forestsLoading) { clearForests(); return; }
          if (!map) return;
          const b = map.getBounds();
          void searchForests([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()], true);
        }}
        weather={showWeather} onWeather={setShowWeather}
        junctionWake={junctionWake} onJunctionWake={(on) => { setJunctionWake(on); void setTraceWakeEnabled(on); }}
        traceState={navId != null || freeRec ? (navPaused ? 'pause' : 'run') : 'none'}
        offVibrate={offVibrate} onOffVibrate={(on) => { setOffVibrate(on); void setOffTrackVibrateEnabled(on); }}
        onBuddies={() => { setBuddies(true); setOpen(false); setSearching(false); }}
        nouveautes={nouveautes(buddiesEtat)}
        onSkiText={() => skiMode('sorties')}
        activity={activity} onActivity={(a) => {
          setActivity(a); closeC2c();
          setToast(a === 'vtt' ? '🚵 Mode VTT : itinéraires VTT, durée à vélo, pente en %, type de chemin des traces'
            : a === 'route' ? '🚴 Mode vélo de route : circuits VisuGPX et Geotrek, durée à vélo, pente en %'
            : a === 'gravel' ? '🚲 Mode gravel : circuits VisuGPX et Geotrek, durée à vélo, pente en %, type de chemin des traces'
            : a === 'rando' ? '🥾 Mode rando : toutes les randos de l’écran (Camptocamp, VisuGPX, Geotrek)' : '⛷ Mode ski de rando : sorties skitour');
        }}
        onTopos={() => openC2c(isBike(activity) ? 'mountain_biking' : 'hiking', isBike(activity) ? activity as Bike : undefined)} />}
      {c2c && <C2cPanel password={[IA_MOT_DE_PASSE_INTEGRE, iaPassword].filter(Boolean).join('\n')} act={c2c.act} bike={c2c.bike} ski={c2c.ski} seuils={seuilsKm(activity)} caches={kmCaches} bbox={c2c.bbox} center={c2c.center} onRoutes={(r) => { if (!c2cStopped) setC2cRoutes(r); }} onLoading={setC2cLoading} onPlace={placeC2c} pick={c2cPick}
        hidden={c2cMap} onMap={() => { setC2cMap(true); remettreRecherche(); }} onClose={closeC2c}
        onShowLine={(sh) => {
          closeC2c();
          showMine(sh.line, { onPaths: false, name: sh.title, kind: srcLabel(sh), topo: sh });
          setToast(`« ${sh.title} » ajoutée à tes traces : profil, 🚗 Y aller, ▶ Commencer, 📶 Hors ligne`);
        }} />}
      {aNoter && <FenetreNote route={aNoter} onClose={() => setANoter(null)} />}
      {topoTrace && <C2cTopo route={topoTrace} password={[IA_MOT_DE_PASSE_INTEGRE, iaPassword].filter(Boolean).join('\n')} onClose={() => setTopoTrace(null)} />}
      {/* Bandeau et bouton empilés (Seb, 4/12) : le bouton ne passe plus par-dessus Liste, Komoot, ✕. */}
      {c2c && c2cMap && <div className="c2c-haut"><div className="c2c-bar">
        <span>{ACTIVITY_ICON[activity]} {!c2cStopped && (c2cLoading || c2cLinesBusy > 0)
          ? (c2cRoutes.length ? `${c2cLines.length} / ${Math.min(c2cRoutes.length, C2C_MAP_LINES)} tracés…` : 'Recherche…')
          : `${c2cVus.length} itinéraire${c2cVus.length > 1 ? 's' : ''}${c2cVus.length < c2cRoutes.length ? ` sur ${c2cRoutes.length}` : ''}${c2cMissing ? ` · ${c2cMissing} sans tracé` : ''} · touche un tracé`}
          {/* Légende touchable (Seb, 4/12) : un appui cache ou remontre les tracés de cette longueur. */}
          <div className="c2c-legende">{legende(seuilsKm(activity)).map((x, f) => <button key={x.texte} className={kmCaches.includes(f) ? 'off' : ''}
            aria-pressed={!kmCaches.includes(f)} onClick={() => basculeKm(f)}><i style={{ background: x.couleur }} />{x.texte}</button>)}</div></span>
        <button onClick={() => setC2cMap(false)}>☰ Liste</button>
        {/* Komoot à l'endroit de la carte (Seb, 4/12) : on ne reprend pas ses données, on y envoie. */}
        <button onClick={() => { const c = map?.getCenter(); if (c && map) window.open(komootLink(c.lat, c.lng, map.getZoom()), '_system'); }}>
          <IconeLien /> Komoot</button>
        <button className="close" onClick={closeC2c} aria-label="Fermer les itinéraires">✕</button>
      </div>
      {(() => {
        const fresh = !!c2cView && !isCovered(c2c.bbox, c2cView);
        const busy = !c2cStopped && (c2cLoading || c2cLinesBusy > 0);
        // Compteur qui monte pendant la recherche : tracés dessinés / tracés à dessiner (100 au plus).
        // Façon Google Maps (Seb, 3/12) : le bouton ne revient que si la carte a été déplacée ou zoomée depuis la recherche,
        // et se cache quand une trace est ouverte.
        if (!busy && (!fresh || traceMenu)) return null;
        // Pendant la recherche, un appui l'arrête et garde les tracés déjà trouvés (Seb, 4/12, façon Google Maps / Komoot).
        return <button className={`search-here${busy ? ' loading' : ''}`} onClick={busy ? stopC2c : searchHere}>
          {busy ? <>■ Arrêter la recherche <span className="points"><i /><i /><i /></span>{c2cRoutes.length ? ` ${c2cLines.length} / ${Math.min(c2cRoutes.length, C2C_MAP_LINES)}` : ''}</>
            : '↻ Rechercher des itinéraires'}</button>;
      })()}</div>}
      {/* Dans un mode 🚵 🚴 🚲 🥾, le même bouton directement sur la carte (Seb) : les itinéraires de l'écran, tracés dessus. */}
      {/* Caché quand une trace est ouverte ou suivie (Seb, 3/12 : il restait indéfiniment). */}
      {/* ⛷ En ski de rando (Seb, 4/12) : le même bouton, pour les itinéraires balisés seulement, quand Skitour n'est pas ouvert. */}
      {!c2c && (activity !== 'ski' || (!skiOn && !skiText && !skiSheet && !topoText && !topoMapOn && !conditions)) && !open && !travel && !lodging && !searching && !framing && map && !traceMenu && navId == null && !freeRec
        && (!c2cDone || (!!c2cView && !isCovered(c2cDone, c2cView))) && !rechercheEnlevee
        && <HorsIcones className="search-here alone avec-croix" cle="rechercheItineraires">
          <button onClick={() => openC2c(isBike(activity) ? 'mountain_biking' : 'hiking', isBike(activity) ? activity as Bike : undefined, true, activity === 'ski')}>
            ↻ Rechercher des itinéraires</button>
          {/* ✕ (Seb, 4/12) : « si on l'enlève, il ne revient pas » (gardé sur le téléphone). Pour chercher ensuite :
              un appui sur le bouton d'activité ouvre la liste des itinéraires de l'écran. */}
          <button className="croix" aria-label="Enlever ce bouton" onClick={() => {
            setRechercheEnlevee(true);
            try { localStorage.setItem('rechercheItinerairesEnlevee', '1'); } catch { /* ignoré */ }
            setToast('Bouton enlevé. Pour chercher des itinéraires : touche le bouton de ton activité.');
          }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
        </HorsIcones>}
      {skiOn && map && !framing && <SkiPanel map={map} password={[IA_MOT_DE_PASSE_INTEGRE, iaPassword].filter(Boolean).join('\n')}
        outings={skiOutings} selected={skiSel} onOutings={setSkiOutings} onSelect={setSkiSel} hidden={!!skiSheet}
        onSheet={(o) => setSkiSheet(rowOf(o))} onMode={skiMode}
        onClose={() => { setSkiOn(false); setSkiOutings([]); setSkiSel(null); }} />}
      {skiSheet && <SkiTextPanel key={skiSheet.id} password={[IA_MOT_DE_PASSE_INTEGRE, iaPassword].filter(Boolean).join('\n')} start={skiSheet}
        onShowOnMap={(_o, at) => { setSkiSheet(null); flyTo(at); }} onClose={() => setSkiSheet(null)} />}
      {skiText && <SkiTextPanel password={[IA_MOT_DE_PASSE_INTEGRE, iaPassword].filter(Boolean).join('\n')}
        onShowOnMap={(o, at) => { setSkiText(false); setTravel(false); setLodging(false); setOpen(false); setSearching(false); setSkiOutings([o]); setSkiSel(0); setSkiOn(true); flyTo(at); }} onClose={() => setSkiText(false)}
        onMode={skiMode} onTopoOnMap={showTopoOnMap} />}
      {conditions && map && <Conditions map={map} onClose={() => setConditions(false)} onSkitour={() => skiMode('sorties')}
        onStations={(lat, lon) => {
          try { localStorage.setItem('meteoStations', '1'); } catch { /* ignoré */ }
          setConditions(false); setSkiText(false); setTopoText(false); setSkiSheet(null); setTopoSheet(null);
          setShowWeather(true); setMeteoCle((k) => k + 1);
          map.flyTo({ center: [lon, lat], zoom: Math.max(map.getZoom(), 10) });
        }} />}
      {topoText && <TopoTextPanel onShowOnMap={showTopoOnMap} password={[IA_MOT_DE_PASSE_INTEGRE, iaPassword].filter(Boolean).join('\n')} onMode={skiMode} onClose={() => setTopoText(false)} />}
      {topoMapOn && map && !framing && <TopoMapPanel map={map} password={[IA_MOT_DE_PASSE_INTEGRE, iaPassword].filter(Boolean).join('\n')}
        topos={topos} selected={topoSel} onTopos={setTopos} onSelect={setTopoSel} hidden={!!topoSheet}
        onOpen={setTopoSheet} onMode={skiMode} pinned={topoPin} onClose={() => { setTopoMapOn(false); setTopos([]); setTopoSel(null); }} />}
      {topoSheet && <TopoTextPanel key={topoSheet.id} onShowOnMap={(t) => { setTopoSheet(null); showTopoOnMap(t); }} password={[IA_MOT_DE_PASSE_INTEGRE, iaPassword].filter(Boolean).join('\n')} start={topoSheet}
        onMode={(m) => { if (m === 'carteTopos') setTopoSheet(null); else skiMode(m); }} onClose={() => setTopoSheet(null)} />}
      {lodging && <LodgingPanel password={[IA_MOT_DE_PASSE_INTEGRE, iaPassword].filter(Boolean).join('\n')} onClose={() => setLodging(false)}
        onProposer={proposerHebergementTrouve}
        onShowOnMap={(p) => { setLodging(false); setLodgingPins(p); }} />}
      {lodgingPins.length > 0 && !lodging && <LodgingsOnMap map={map} items={lodgingPins} onProposer={proposerHebergementTrouve} onList={() => setLodging(true)} onClose={() => setLodgingPins([])} />}
      {buddies && <Buddies key={JSON.stringify(buddiesDepart ?? '') + (typeof buddiesDepart === 'object' && 'joint' in buddiesDepart ? buddiesDepart.joint?.map((f) => `${f.name}${f.lastModified}`).join() ?? '' : '')} onToast={toastDuree} onClose={() => { setBuddies(false); setBuddiesDepart(undefined); }} onAccount={() => setAccount(true)}
        onExpenses={() => setExpenses(true)} onLodging={() => { setBuddies(false); setLodging(true); }} depart={buddiesDepart}
        onTravel={() => { setBuddies(false); setLodging(false); setTravel(true); setOpen(false); setSearching(false); }}
        onCarte={montrerBuddies}
        onBandeau={() => { setBuddies(false); setBuddiesDepart(undefined); setNature(false); setBandeau(true); }} />}
      {pointBuddy && (!buddies || !!pointBuddy.cache) && <PointSurCarte map={map} p={pointBuddy} />}
      <VoituresSurCarte map={map} />
      <EpinglesPartageesSurCarte map={map} />
      {garer && <GarerVoiture map={map} onClose={() => setGarer(false)} onToast={setToast} />}
      {poserEpingle && <PoserEpingle map={map} onClose={() => setPoserEpingle(false)} onToast={setToast} traceEnCours={recording}
        onTrace={(p) => garderEpinglesTrace([...epinglesTrace.current, { ...p, vu: true }])} />}
      {positionsBuddy && !buddies && <PositionsBuddiesSurCarte key={positionsBuddy} map={map} centre={positionsBuddy} />}
      {!positionsBuddy && !carteSortie && <BuddiesVisiblesSurCarte map={map} />}
      {carteSortie && !buddies && !drawing && <BandeauSortie key={`${carteSortie.sortie.id}${carteSortie.parler}`} x={carteSortie.sortie} traces={carteSortie.traces} parler={carteSortie.parler}
        onRetour={retourSortie} onFermer={() => setCarteSortie(null)}
        onAlbum={() => { setBuddiesDepart({ ecran: 'album', sortie: carteSortie.sortie.id, groupe: carteSortie.sortie.groupe }); setCarteSortie(null); setBuddies(true); }}
        onCarnet={() => { setBuddiesDepart({ ecran: 'carnet', sortie: carteSortie.sortie.id, groupe: carteSortie.sortie.groupe }); setCarteSortie(null); setBuddies(true); }}
        onCount={() => { setBuddiesDepart({ ecran: 'count', sortie: carteSortie.sortie.id, groupe: carteSortie.sortie.groupe }); setCarteSortie(null); setBuddies(true); }}
        onDodo={() => { setBuddiesDepart({ ecran: 'dodo', sortie: carteSortie.sortie.id, groupe: carteSortie.sortie.groupe }); setCarteSortie(null); setBuddies(true); }}
        onPlanning={(id, remplir) => { setBuddiesDepart({ ecran: remplir ? 'dispos' : 'planning', id, groupe: carteSortie.sortie.groupe }); setCarteSortie(null); setBuddies(true); }}
        onNouveauPlanning={() => { setBuddiesDepart({ ecran: 'nvPlanning', groupe: carteSortie.sortie.groupe, poster: { sortie: carteSortie.sortie.id } }); setCarteSortie(null); setBuddies(true); }}
        onToast={setToast} map={map} />}
      {associer && traceMenu && selected && isMine(selected.id) && <AssocierPanel nom={selected.name} lien={selected.lien ?? null} onToast={setToast}
        jour={selected.savedId != null ? jourDeLaTrace(deLaTrace(photosTraces, selected.savedId), selected.savedId) : undefined}
        ouverte={carteSortie?.sortie ?? null} onFermer={() => setAssocier(false)}
        onChoisir={(l) => {
          changeMine(selected.id, { lien: l });
          if (!l) { setToast(`« ${selected.name} » n'est plus associée`); return; }
          // Associée = partagée là-bas : elle apparaît sur la carte de la sortie pour mes buddies.
          partagerTrace(selected.name, selected.segments.flat().map((p) => [p.lon, p.lat]), '', l.sortie ? { sorties: [l.sortie], groupes: [] } : { sorties: [], groupes: [l.groupe] });
          const n = nomLien(l, vueBuddies(buddiesEtat).sorties, groupesBuddies(buddiesEtat));
          setToast(navigator.onLine ? `✓ « ${selected.name} » est dans « ${n.titre} »` : `« ${selected.name} » ira dans « ${n.titre} » au retour du réseau 🕓`);
        }} />}
      {partage && <PartagePanel nom={partage.nom} ligne={partage.ligne} hebergement={partage.hebergement} onAilleurs={partage.ailleurs} onFermer={() => setPartage(null)} onToast={setToast} />}
      {account && <Account onToast={setToast} onClose={() => setAccount(false)} onSupport={() => void ecrireAuSupport()}
        onGroupe={(id) => { setAccount(false); setBuddiesDepart(id); setBuddies(true); }} />}
      {/* Pseudo unique et obligatoire (Seb, 1/12) : demandé à l'ouverture tant que le compte ne l'a pas choisi. */}
      <ChoisirPseudo onToast={setToast} />
      {expenses && <Expenses password={[IA_MOT_DE_PASSE_INTEGRE, iaPassword].filter(Boolean).join('\n')} onToast={setToast} onClose={() => setExpenses(false)} />}
      {travel && <TravelPanel password={[IA_MOT_DE_PASSE_INTEGRE, iaPassword].filter(Boolean).join('\n')}
        here={position ? { label: 'Ma position', lon: position.lon, lat: position.lat } : null}
        routes={travelRoutes} selected={travelSel}
        onRoutes={(r, i) => { setTravelRoutes(r); setTravelSel(i); }}
        onClose={() => { setTravel(false); setTravelRoutes([]); }} />}
      <DoigtsSurCarte map={map} onToast={setToast} />
      <PropositionCarteAppli onToast={setToast} />
      <AvantAppel />
      {positionQui && <AppelerQui titre="Partager ma position avec qui ?" verbe="Partager ma position avec" memoire="positions-recentes" icone={<PositionIcon on />}
        choix={(dest, nom) => void basculerPosition(buddiesEtat, { cibles: [dest.sortie ? { sortie: dest.sortie } : { groupe: dest.groupe ?? '' }], nom }, setToast)
          .then((on) => { if (on) gpsOn(); })} onClose={() => setPositionQui(false)} onToast={setToast} />}
      {partageQui && <AppelerQui titre="Montrer ma carte à qui ?" verbe="Montrer ma carte à" memoire="cartes-recentes" icone={<IconeSuisCarte />}
        choix={(dest, nom) => partagerMaCarteAvec(dest, nom, setToast)} onClose={() => setPartageQui(false)} onToast={setToast}
        pied={<button className="aq-journal" onClick={() => void envoyerJournal(setToast)}>Envoyer le journal (quand ça a coincé)</button>} />}
      <BarreAppel />
      <EcranSuivi />
      <CarteSuivie map={map} fond={baseLayer} onFond={setBaseLayer} mes={tracesMontrees} onInvitees={setInvitees} onToast={setToast}
        calques={{ pente: showSlopes, ombres: showShade, drones: showDrones, meteo: showWeather,
          soleil: showSoleil ? { m: mesureSoleil, mois: moisSoleil } : null, legPentes: legendePentes, chemins: wayTypesOn }}
        onCalques={(c) => {
          setShowSlopes(c.pente); setShowShade(c.ombres); setShowDrones(c.drones); setShowWeather(c.meteo);
          // Carte Soleil de celui que je suis : son mois et sa mesure (sans toucher ma mesure gardée sur le téléphone).
          setShowSoleilBrut(!!c.soleil); if (c.soleil) { setMoisSoleil(c.soleil.mois); setMesureBrute(c.soleil.m); }
          if (c.legPentes != null) setLegendePentes(c.legPentes);
          if (c.chemins != null) setWayTypesOn(c.chemins);
        }}
        profil={selected} onProfil={(t) => void selectTrail(t)}
        menu={traceMenu && selected && isMine(selected.id) && !modifier && !survol && !drawing ? { pente: drawnSlopes, profil: drawnProfile } : null}
        onMenu={setMenuSuivi} />
      <EcranSonnerie onToast={setToast} />
      <PhotosRecues onSupport={(f) => void supportAvec(f).catch((err) => setToast((err as Error).message))} onTrace={(t) => { setTriTrace(t); setBandeauTri(null); }} ici={position ? { lon: position.lon, lat: position.lat } : null} onToast={setToast} onAlbum={(x) => { setCarteSortie(null); setBuddiesDepart({ ecran: 'album', sortie: x.id, groupe: x.groupe }); setBuddies(true); }} />
      <Restauration cache={account || accueilOuvert} />
      {toast && <div className="toast">{toast}</div>}
      {captureProposee && <div className="capture-support">
        <button onClick={() => { const p = captureProposee; setCaptureProposee(null); void captureVersSupport(p); }}>Écrire au support ?</button>
        <button className="capture-support-non" aria-label="Fermer" onClick={() => setCaptureProposee(null)}>✕</button>
      </div>}
      {showOffline && !open && !drawing && !framing && (
        <PhoneSpacePanel cartes={stored.scan25Bytes + stored.planignBytes + stored.mntBytes} squares={owned.size} squaresBytes={ownedBytes}
          ouvert={placeOuverte} onOuvrir={() => setPlaceOuverte(true)} onFermer={() => setPlaceOuverte(false)} zoneOuverte={!!selection} onEteindre={() => toggleOffline(false)} />
      )}
      {/* Nouvelle version : fenêtre au centre, bien lisible (Seb 25/11), cachée pendant un suivi de trace, une sortie enregistrée ou un survol. */}
      {maj.build && navId == null && !recording && !survol && !filmTrail && (
        <div className="maj-voile">
          <div className="maj-fenetre" role="dialog" aria-label="Nouvelle version">
            <span className="maj-icone">⬇️</span>
            <b>Nouvelle version</b>
            <span>Version {maj.build} prête à installer.</span>
            <button className="primary" onClick={maj.installer}>Installer</button>
            <button className="maj-plus-tard" onClick={maj.plusTard}>Plus tard</button>
          </div>
        </div>
      )}
      {/* Panneau d'accueil : une seule fois, à la première ouverture (Seb, 26/11), après l'écran de connexion (Seb, 27/11) ;
          « C'est parti » la 1re fois mène à la carte vue de haut, centrée sur ma position. */}
      {!account && <Accueil texte={actus.accueil?.texte} onFerme={() => setAccueilOuvert(false)} onPremiereFois={() => {
        map?.easeTo({ zoom: VUE_DE_HAUT, duration: 800 });
        navigator.geolocation?.getCurrentPosition((p) => map?.easeTo({ center: [p.coords.longitude, p.coords.latitude], zoom: VUE_DE_HAUT, duration: 800 }),
          () => undefined, { enableHighAccuracy: false, timeout: 20_000, maximumAge: 600_000 });
      }} />}
      {/* 📰 Les actus du Super User, après la connexion et l'accueil (Seb, 30/11). */}
      {!account && !accueilOuvert && !maj.build && !arrivees.length && <FenetreActus actus={actus.actus} />}
      {arrivees.length > 0 && !maj.build && (
        <div className="maj-voile" onClick={vuArrivees}>
          <div className="maj-fenetre notifs-fenetre" role="dialog" aria-label="Pendant ton absence" onClick={(ev) => ev.stopPropagation()}>
            <b>Pendant ton absence</b>
            <ul>{arrivees.slice(-8).map((n, i) => <li key={i}><small>{n.titre}</small><span>{n.ligne}</span></li>)}</ul>
            <button className="primary" onClick={vuArrivees}>OK</button>
          </div>
        </div>
      )}
      {/* Météo : barre en bas, posée au-dessus des panneaux du bas, jamais dessous (Seb, 1/12). */}
      {showWeather && map && <BarresBas>
        <WeatherLayer key={meteoCle} map={map} hidden={framing || drawing} onToast={setToast} onClose={() => setShowWeather(false)} />
      </BarresBas>}
      {/* Légende des pentes tant que le calque est allumé, en France (Seb, 5/12) : croix = éteindre le calque, glisser = déplacer. */}
      {showSlopes && legendePentes && !pays && !framing && !drawing && <SlopeLegend onClose={() => setShowSlopes(false)} />}
      {/* Carte Soleil : légende avec le mois et Énergie / Durée tant que le calque est allumé ; sa croix l'éteint (Seb, 5/12). */}
      {showSoleil && map && !pays && !framing && !drawing && <SoleilLegend map={map} mois={moisSoleil} onMois={setMoisSoleil} mesure={mesureSoleil} onMesure={setMesureSoleil} onClose={() => setShowSoleil(false)} />}
      {/* Ombres : panneau en haut, en face du joystick, plus petit (Seb, 4/12, maquette A). */}
      {showShade && map && <div className="barre-haut">
        <ShadeFilm map={map} hidden={framing || drawing} onClose={() => setShowShade(false)} />
      </div>}

      {framing && map && <FrameOverlay map={map} label={undefined}
        onDone={(b) => {
          if (framingFor === 'randos') { void searchTrails(b); return; }
          if (framingFor === 'forets') { void searchForests(b); return; }
          setFraming(false); setTab('horsligne'); setOpen(true);
          void downloadZone(b);
        }}
        onCancel={() => { setFraming(false); setOpen(true); }} />}

      {searching ? (
        <SearchBar onToast={setToast} near={map ? { lon: map.getCenter().lng, lat: map.getCenter().lat } : undefined} onClose={() => setSearching(false)}
          onRefuges={(d) => { setSearching(false); void chercherRefuges(d); }} password={[IA_MOT_DE_PASSE_INTEGRE, iaPassword].filter(Boolean).join('\n')}
          onTopo={(t) => { setSearching(false); setTopoSheet(t); }} onLodgings={(l) => { setSearching(false); setLodging(false); setLodgingPins(l); }} onSortie={(x) => { setSearching(false); setSkiSheet(x); }} onPick={(p) => {
          setSearching(false);
          setFollow(false);
          // Quitter le suivi de ◎ : MapLibre ne le lâche pas sur un flyTo qui zoome (isZooming), et le GPS
          // ramenait la carte sur moi. Un jumpTo sans zoom le passe en arrière-plan ; ◎ recentre ensuite.
          map?.jumpTo({ center: map.getCenter() });
          map?.flyTo({ center: [p.lon, p.lat], zoom: p.zoom, duration: 1500 });
          setTarget({ lon: p.lon, lat: p.lat, label: p.label });
        }} />
      ) : null}

      {target && bulleLieu && createPortal(<>
        <svg className="lieu-trait" width="1" height="1" aria-hidden="true"><line x1="0" y1="0" x2="0" y2="0" /></svg>
        <div className="lieu-bulle">
          <span>{target.label.split(',')[0]}</span>
          <button className="lieu-aller" onClick={() => openDirections(target.lat, target.lon)} aria-label={`Y aller : ${target.label} (Google Maps)`}>
            {LOSANGE_Y_ALLER}
          </button>
          <button className="lieu-meteo" onClick={() => ouvrirDansAppli(meteoblueUrl(target.lat, target.lon, null, jourIso(new Date())))}
            aria-label={`Météo Meteoblue : ${target.label}`}><MeteoIcon /></button>
          <button className="lieu-fermer" onClick={() => setTarget(null)} aria-label="Enlever l'étiquette">
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        </div>
        <button className="lieu-mini" onClick={() => setLieuOuvertLoin(true)} aria-label={`${target.label} : montrer l'étiquette`}>{LOSANGE_Y_ALLER}</button>
        <span className="lieu-point" />
      </>, bulleLieu)}

      <section className={`sheet ${open ? 'open' : ''}${sheet.classe}`} hidden={!bandeau}>
        <div {...sheet.prise}><div className="handle" />
        <nav className="tabs">
          <button className="close" onClick={() => { setNature(true); setBandeau(false); setSearching(false); }} aria-label="Masquer l'interface (mode nature)">✕</button>
          <button className={`icon ${tab === 'usage' ? 'active' : ''}`} onClick={() => { setTab('usage'); setOpen(true); }}
            aria-label="Usage IA et mémoire" title="Usage IA et mémoire">📊</button>
          {(['sortie', 'randos', 'forets', 'horsligne', 'mesures', 'versions'] as Exclude<Tab, 'usage'>[]).map((t) => (
            <button key={t} className={tab === t ? 'active' : ''} onClick={() => { setTab(t); setOpen(true); void refreshStored(); }}>
              {{ sortie: 'Sortie', randos: 'Randos', forets: 'Forêts', horsligne: 'Hors ligne', mesures: 'Mesures', versions: 'Versions' }[t]}
            </button>
          ))}
        </nav></div>

        {open && tab === 'sortie' && (
          <div className="pane">
            <div className="stats">
              <div><b>{formatKm(stats.distanceM)}</b><span>distance</span></div>
              <div><b>{Math.round(stats.gainM)} m</b><span>D+</span></div>
              <div><b>{formatDuration(stats.durationMs)}</b><span>durée</span></div>
              <div><b>{recorded.length}</b><span>points</span></div>
            </div>
            <div className="row">
              <select value={mode} disabled={recording} onChange={(e) => setMode(e.target.value as GpsMode)}>
                <option value="rando">Rando (10 m)</option>
                <option value="velo">Vélo (20 m)</option>
                <option value="eco">Économie (50 m)</option>
              </select>
              <select value={sourceKind} disabled={recording} onChange={(e) => setSourceKind(e.target.value as SourceKind)}>
                <option value="gps">GPS réel</option>
                <option value="sim10">Simulation ×10</option>
                <option value="sim60">Simulation ×60</option>
              </select>
            </div>
            <div className="row">
              {recording
                ? <button className="primary stop" onClick={stopRecording}>Arrêter</button>
                : <button className="primary" onClick={startRecording}>Démarrer</button>}
              <label><input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} /> Suivre</label>
            </div>
            {recording && reasons.length > 0 && <p className="hint">Économie active : {reasons.join(', ')}</p>}
            <BatteryShortcuts />
            <div className="row">
              <button onClick={exportGpx} disabled={!recorded.length}>Exporter GPX</button>
              <label className="file">Importer GPX<input type="file" accept=".gpx,application/gpx+xml" onChange={(e) => e.target.files?.[0] && importGpx(e.target.files[0])} /></label>
              {imported.length > 0 && <button onClick={() => setImported([])}>Effacer l'import</button>}
            </div>
          </div>
        )}

        {open && tab === 'randos' && (
          <div className="pane">
            <p className="hint">Encadre une zone : les randos balisées d'OpenStreetMap s'affichent en tracés ({OSM_ATTRIBUTION}), et celles trouvées sur le web en points orange, avec le lien de leur page.</p>
            <div className="row">
              <button className="primary" disabled={!map} onClick={() => { setFramingFor('randos'); setFraming(true); setOpen(false); }}>Encadrer une zone</button>
              <button disabled={!map} onClick={startDrawing}>✏ Tracer au doigt</button>
              <button onClick={() => void openTraceList()}>📂 Mes traces</button>
              <button onClick={() => void openTraceFile()}>📥 Ouvrir un fichier</button>
              <button disabled={!map} onClick={() => {
                const b = map!.getBounds();
                void searchTrails([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]);
              }}>Zone affichée</button>
            </div>
            {trailsMsg && <p className="hint">{trailsMsg}</p>}
            {webMsg && <p className="hint">{webMsg}</p>}
            {hikeSel != null && webHikes[hikeSel] && (() => { const h = webHikes[hikeSel]; return (
              <div className="trail-card hike-card">
                <b>{h.nom}</b>
                <span className="hint">{hikeDetail(h)}</span>
                {h.resume && <span>{h.resume}</span>}
                <div className="row">
                  <button className="primary" onClick={() => openLink(h.url)}>Ouvrir la page</button>
                  <button onClick={() => setTarget({ lon: h.lon, lat: h.lat, label: `Départ de « ${h.nom} »` })}>Y aller</button>
                  <button onClick={() => setHikeSel(null)}>Fermer</button>
                </div>
              </div>); })()}
            {selected && (
              <div className="trail-card">
                <b>{selected.name}</b>
                <span className="hint">{selected.kind}{selected.id > 0 && <> · <a href={`https://www.openstreetmap.org/relation/${selected.id}`} target="_blank" rel="noreferrer">fiche OSM</a></>}
                  {selected.segments.length > 1 && ` · ${selected.segments.length} morceaux`}</span>
                <div className="stats">
                  <div><b>{formatKm(selected.distanceM)}</b><span>distance</span></div>
                  <div><b>{typeof elevated === 'object' && elevated ? `${Math.round(elevated.gainM)} m` : elevated === 'loading' ? '…' : '—'}</b><span>D+</span></div>
                  <div><b>{typeof elevated === 'object' && elevated ? `${Math.round(elevated.lossM)} m` : elevated === 'loading' ? '…' : '—'}</b><span>D−</span></div>
                  <div><b>{typeof elevated === 'object' && elevated ? formatHours(vtt ? bikeHours(selected.distanceM, elevated.gainM) : walkingHours(selected.distanceM, elevated.gainM, elevated.lossM)) : elevated === 'loading' ? '…' : '—'}</b><span>{vtt ? 'à vélo' : 'marche'}</span></div>
                </div>
                {typeof elevated === 'object' && elevated && <Profile segments={elevated.segments} cursor={profCursor} onCursor={setProfCursor} pctFirst={vtt}
                  runs={Array.isArray(selRuns) ? selRuns : null} />}
                {wantWays && (selRuns === 'loading' ? <p className="hint">Recherche des types de chemin…</p>
                  : Array.isArray(selRuns) && <WayLegend runs={selRuns} />)}
                {elevated === 'error' && <p className="hint">Altitudes indisponibles (service IGN injoignable) : le GPX sera exporté sans altitude.</p>}
                <div className="row">
                  <button className="primary" onClick={exportTrail} disabled={elevated === 'loading'}>Exporter GPX</button>
                  <button onClick={() => void selectTrail(null)}>Fermer</button>
                </div>
              </div>
            )}
            {trails.length > 0 && (
              <ul className="trail-list">
                {trails.map((t) => (
                  <li key={t.id}>
                    <button className={selected?.id === t.id ? 'active' : ''} onClick={() => void selectTrail(t)}>
                      <i style={{ background: t.color }} />
                      <span><b>{t.name}</b><small>{t.kind} · {formatKm(t.distanceM)}</small></span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {webHikes.length > 0 && (
              <ul className="trail-list">
                {webHikes.map((h, i) => (
                  <li key={h.url + i}>
                    <button className={hikeSel === i ? 'active' : ''} onClick={() => selectHike(i)}>
                      <i style={{ background: '#f28c28' }} />
                      <span><b>{h.nom}</b><small>{hikeDetail(h)}</small></span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {(trails.length > 0 || webHikes.length > 0) && <button onClick={() => {
              webAbort.current?.abort();
              setTrails([]); setFrame(null); void selectTrail(null); setTrailsMsg(''); setWebHikes([]); setHikeSel(null); setWebMsg('');
            }}>Effacer les randos de la carte</button>}
            {<label className="field">{IA_MOT_DE_PASSE_INTEGRE ? 'Mot de passe de recherche de secours (vide : celui intégré à l’appli)' : 'Mot de passe de recherche (randos sur le web, prix, hébergements)'}
              <input type="password" value={iaPassword} onChange={(e) => void saveIaPassword(e.target.value)} autoCapitalize="off" autoCorrect="off" />
            </label>}
          </div>
        )}

        {open && tab === 'forets' && (
          <div className="pane">
            <p className="hint">Forêts par essence (hêtraies, pinèdes, chênaies…) de la carte forestière IGN. Touche une forêt sur la carte pour son détail. {BDFORET_ATTRIBUTION}.</p>
            <div className="row">
              <button className="primary" disabled={!map} onClick={() => {
                const b = map!.getBounds();
                void searchForests([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]);
              }}>Zone affichée</button>
              <button disabled={!map} onClick={() => { setFramingFor('forets'); setFraming(true); setOpen(false); }}>Encadrer une zone</button>
            </div>
            {forestsMsg && <p className="hint">{forestsMsg}</p>}
            {forests.length > 0 && (
              <ul className="trail-list">
                {groupByEssence(forests).map((g) => (
                  <li key={g.essence}>
                    <button className={forestFilter.has(g.essence) ? 'active' : ''} onClick={() => toggleEssence(g.essence)}>
                      <i style={{ background: g.color }} />
                      <span><b>{forestFilter.has(g.essence) ? '✓ ' : ''}{g.essence}</b><small>{formatHa(g.areaHa)} · {g.count} massif{g.count > 1 ? 's' : ''}</small></span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {forests.length > 0 && (
              <div className="row">
                {forestFilter.size > 0 && <button onClick={() => setForestFilter(new Set())}>Toutes les essences</button>}
                <button onClick={clearForests}>Effacer les forêts</button>
              </div>
            )}
          </div>
        )}

        {open && tab === 'horsligne' && (
          <div className="pane">
            <label className="field">Clé IGN pour le SCAN 25
              <input value={apiKey} onChange={(e) => saveKey(e.target.value.trim())} autoCapitalize="off" autoCorrect="off" />
            </label>
            <div className="row">
              <button onClick={testKey}>Tester la clé</button>
              <label><input type="checkbox" defaultChecked onChange={(e) => { prefs.cacheViewed = e.target.checked; }} /> Garder les tuiles vues</label>
            </div>
            <p className="hint"><b>En vert sur la carte : déjà gardé sur le téléphone.</b> Ce qui est déjà là n'est jamais retéléchargé.</p>
            <p className="hint">« Tracer un rectangle » : trace du doigt le coin de la rando sur la carte, ses tuiles se téléchargent. Fond affiché ({BASE_MODES[baseLayer]}) : {offlinePlan(baseLayer, OFFLINE_MIN_ZOOM, OFFLINE_MAX_ZOOM)
              .map((p) => `${LAYERS[p.layer].label} z${p.minZoom}-${p.maxZoom}`).join(' + ')}.
              En stock : {stored.scan25} tuiles SCAN 25 ({formatMo(stored.scan25Bytes)}), {stored.planign} tuiles Plan IGN ({formatMo(stored.planignBytes)}), {stored.mnt} tuiles de relief pour les ombres ({formatMo(stored.mntBytes)}), {droneZones.features.length} zones drones.</p>
            <p className="hint"><b>Place prise sur le téléphone : {formatMo(stored.scan25Bytes + stored.planignBytes + stored.mntBytes)}</b>. Les tuiles sont gardées quand l'appli se met à jour ; seule la désinstallation les efface.</p>
            <div className="row">
              <button className="primary" disabled={!map} onClick={() => { setFramingFor('horsligne'); setFraming(true); setOpen(false); }}>Tracer un rectangle</button>
            </div>
            <div className="row">
              <button onClick={() => abort.current?.abort()}>Arrêter</button>
              <button onClick={clearZone}>Vider</button>
            </div>
            {progress && (
              <>
                {downloading && <p className="hint">En cours : {downloading}</p>}
                <progress max={progress.total} value={progress.done + progress.failed} />
                <p className="hint">{progress.done}/{progress.total} tuiles, {progress.failed} échecs, {(progress.bytes / 1e6).toFixed(1)} Mo, {(progress.elapsedMs / 1000).toFixed(1)} s</p>
              </>
            )}
          </div>
        )}

        {open && tab === 'versions' && <div className="pane"><Versions /></div>}
        {open && tab === 'usage' && <div className="pane"><Usage /></div>}

        {open && tab === 'mesures' && (
          <div className="pane">
            <table className="metrics"><tbody>
              <tr><td>Plateforme</td><td>{Capacitor.getPlatform()}</td></tr>
              <tr><td>Tuiles hors ligne</td><td>{stored.scan25 + stored.planign} ({formatMo(stored.scan25Bytes + stored.planignBytes)})</td></tr>
              <tr><td>Première carte affichée</td><td>{metrics.firstMapRenderMs} ms</td></tr>
              <tr><td>Tuiles disque / réseau / erreurs</td><td>{metrics.tilesFromDisk} / {metrics.tilesFromNetwork} / {metrics.tileErrors}</td></tr>
              <tr><td>Temps moyen par tuile</td><td>{avgTile.toFixed(1)} ms</td></tr>
              <tr><td>Positions reçues / lots / rejetées</td><td>{metrics.gpsFixes} / {metrics.gpsBatches} / {metrics.gpsRejected}</td></tr>
              <tr><td>Réglage GPS</td><td>{applied.current ? `${applied.current.priority}, ${applied.current.intervalMs / 1000} s, ${applied.current.minDistanceM} m, lot ${applied.current.maxDelayMs / 1000} s` : '—'}</td></tr>
              <tr><td>Bench caméra</td><td>{camBench === 'running' ? 'en cours…' : camBench
                ? `${camBench.fps} img/s, p50 ${camBench.p50} / p95 ${camBench.p95} / p99 ${camBench.p99} ms, ${camBench.late} en retard`
                : '—'}</td></tr>
            </tbody></table>
            <div className="row">
              <button onClick={() => setTick((n) => n + 1)}>Rafraîchir</button>
              <button disabled={!map || camBench === 'running'} onClick={async () => {
                setCamBench('running');
                setOpen(false);
                setCamBench(await runCameraBench(map!));
                setOpen(true);
              }}>Bench caméra 30 s</button>
            </div>
          </div>
        )}
        {open && status && <p className="status">{status}</p>}
      </section>
    </div>
  );
}

/** 2,6 h → « 2h35 ». */
function formatHours(h: number) {
  const min = Math.round(h * 60);
  return `${Math.floor(min / 60)}h${String(min % 60).padStart(2, '0')}`;
}
