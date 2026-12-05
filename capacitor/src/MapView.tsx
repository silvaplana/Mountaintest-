import * as maplibregl from 'maplibre-gl';
import { couleursPistes, SANS_LONGUEUR } from './topos/couleurs';
import type { GeoJSONSource, Map as MlMap } from 'maplibre-gl';
import { SOLEIL_SOURCE, soleilTiles, type Mesure } from './shade/soleil';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { useEffect, useRef, useState } from 'react';
import { AUTO_PLAN_UNTIL, AUTO_SCAN_FROM, DISPLAY_MAX_ZOOM, LA_CIOTAT_CENTER, LAYERS, type BaseMode } from './config';
import { bench, metrics } from './metrics';
import { toLineString, type TrackPoint } from './track/gpx';
import { bboxPolygon, trailEndsGeoJson, trailsGeoJson, type Trail } from './trails/osmTrails';
import { ajouterImagesSens, SENS_LAYOUT } from './sensTrace';
import { webHikesGeoJson, type WebHike } from './trails/webHikes';
import type { Bbox } from './config';
import { forestsGeoJson, type Forest } from './forests/bdForet';
import type { CarRoute } from './travel/travel';
import { outingLabel, parkingText, topoLine, type Outing, type TopoRow } from './ski/skitour';
import { placeLabels } from './ski/labels';
import { GR_COLOR, isWide, WAY_COLOR, type WayType } from './trails/wayTypes';
import { RELIEF_SOURCE } from './shade/terrain';
import { SWISS_SOURCE, viewTouchesSwitzerland } from './suisse/swisstopo';
import { SPAIN_SOURCE, viewTouchesSpain } from './espagne/ignEspana';
import { ITALY_SOURCE, viewTouchesItaly } from './italie/osmTopo';
import { AUSTRIA_SOURCE, viewTouchesAustria } from './autriche/osmTopo';
import { BAVARIA_BBOX, BAVARIA_SOURCE } from './baviere/dtk';
import { GERMANY_SOURCE, viewTouchesGermany } from './allemagne/osmTopo';
import { noter } from './buddies/journal';

/**
 * Cartes des pays voisins : vue de haut, seul le Plan IGN, uniforme partout ; en se rapprochant, la carte du pays
 * apparaît en fondu, entière au zoom COUNTRY_MAP_FULL. Hors de France, le Plan IGN devient blanc dès que la carte
 * charge ses tuiles du zoom 8 (vers le zoom 6,5 à l'écran, captures GitHub du 3/12) : la carte du pays doit être
 * entière avant, sinon tout est blanc (Seb, 3/12, Munich).
 */
export const COUNTRY_MAP_FROM = 5.5;
export const COUNTRY_MAP_FULL = 6.5;
const COUNTRY_FADE: ['interpolate', ['linear'], ['zoom'], number, number, number, number] =
  ['interpolate', ['linear'], ['zoom'], COUNTRY_MAP_FROM, 0, COUNTRY_MAP_FULL, 1];

/** Zoom à partir duquel on écrit les étiquettes des sorties (sommets), puis montre les parkings : de loin, des points seuls. */

/** Vert du calque « Hors ligne » : zones gardées et traces, la même couleur (Seb, 26/11). */
const OFFLINE_GREEN = '#0f7a45';
/** Carrés gardés en Plan IGN seulement (moins détaillé que le SCAN 25). */
const OFFLINE_BLUE = '#1e6fd9';

export interface MapViewProps {
  baseLayer: BaseMode;
  showSlopes: boolean;
  /** Carte Soleil allumée (mesure et mois montrés), sinon null. */
  soleil?: { mesure: Mesure; mois: number } | null;
  /** Calque des zones interdites ou limitées aux drones de loisir. */
  showDrones: boolean;
  /** Zones drones gardées sur le téléphone : dessinées à la place du calque image quand il n'y a pas de réseau. */
  droneZones: GeoJSON.FeatureCollection;
  /** « Hors ligne » ouvert : carrés déjà gardés sur le téléphone, en vert. */
  offlineCover: GeoJSON.FeatureCollection | null;
  /**
   * Calque « Hors ligne » (Seb, 26/11) : voile sur ce qui n'est pas gardé, bord vert de ce qui l'est,
   * et toutes les traces gardées dans le même vert. Rien n'y est touchable, c'est juste un calque. Null = éteint.
   */
  offlineLayer: { veil: GeoJSON.FeatureCollection; edge: GeoJSON.FeatureCollection; fill: GeoJSON.FeatureCollection; plan: GeoJSON.FeatureCollection; traces: GeoJSON.FeatureCollection } | null;
  onDroneZone?: (text: string) => void;
  recorded: TrackPoint[];
  imported: TrackPoint[];
  position: { lat: number; lon: number } | null;
  follow: boolean;
  /** Faux quand l'appli est en arrière-plan : on ne redessine rien pour économiser la batterie. */
  visible: boolean;
  onMapReady?: (map: MlMap) => void;
  /** Le contrôle « me localiser », piloté par les boutons permanents (QuickButtons). */
  onGeolocate?: (g: maplibregl.GeolocateControl) => void;
  /** Randos OSM trouvées dans la zone encadrée, celle choisie, et le cadre. */
  trails: Trail[];
  selectedTrail: Trail | null;
  frame: Bbox | null;
  onTrailClick?: (id: number, at: { lon: number; lat: number }) => void;
  /** Point du profil sous le doigt (pente), affiché sur le tracé. */
  cursor?: { lon: number; lat: number } | null;
  /** Étiquettes de pente le long des tracés (case Pentes cochée). */
  slopeTags?: { lon: number; lat: number; deg: number; text: string }[];
  /** 🚵 Type de chemin le long de la trace choisie (mode VTT) : un bout de trait par portion, de sa couleur. */
  wayLines?: { type: WayType; gr: boolean; coords: [number, number][] }[];
  /** 🥾 / 🚵 Itinéraires Camptocamp : un point au départ de chacun, et le tracé des plus proches (façon Komoot). */
  c2cPoints?: { id: number; lon: number; lat: number; lengthM?: number | null }[];
  /** Seuils (km) des couleurs des pistes : vert, bleu, rouge, noir selon la longueur (Seb, 3/12). */
  c2cSeuils?: [number, number, number];
  c2cLines?: { id: number; line: { lon: number; lat: number }[] }[];
  onC2cClick?: (id: number) => void;
  /** Randos trouvées sur le web par Claude : un point par rando, celle choisie en surbrillance. */
  webHikes: WebHike[];
  selectedHike: number | null;
  onHikeClick?: (i: number) => void;
  /** Forêts par essence (BD Forêt IGN) et essences choisies (vide : toutes). */
  forests: Forest[];
  forestFilter: Set<string>;
  onForestClick?: (f: { essence: string; type: string; ha: number }) => void;
  /** Voyage en voiture : itinéraires trouvés (un trait de couleur chacun) et celui choisi. */
  travelRoutes?: CarRoute[];
  travelSel?: number;
  onTravelClick?: (i: number) => void;
  /** Sorties skitour.fr : un point bleu par sortie, celle choisie en violet. */
  skiOutings?: Outing[];
  skiSel?: number | null;
  onSkiClick?: (i: number) => void;
  /** Appui sur l'étiquette de la sortie choisie : ouvrir sa fiche. */
  onSkiOpen?: (i: number) => void;
  /** Appui ailleurs sur la carte : l'étiquette de la sortie choisie disparaît. */
  onSkiClear?: () => void;
  /** Topos skitour.fr (carte des topos) : un point orange par topo, à son départ ; celui choisi en violet avec son étiquette. */
  topos?: TopoRow[];
  topoSel?: number | null;
  onTopoClick?: (i: number) => void;
  /** Appui sur l'étiquette du topo choisi : ouvrir sa fiche. */
  onTopoOpen?: (i: number) => void;
  /** Vue 3D : vrai quand la carte est inclinée ou tournée (relief allumé, rotation permise). */
  onTilt?: (tilted: boolean) => void;
}

// Le worker MapLibre est empaqueté par Vite avec l'appli : il marche hors ligne.
maplibregl.setWorkerUrl(workerUrl);

const VIEW_KEY = 'derniereVue';
function savedView(): { center: [number, number]; zoom: number } {
  try {
    const v = JSON.parse(localStorage.getItem(VIEW_KEY) ?? 'null') as { lon: number; lat: number; zoom: number } | null;
    if (v && Number.isFinite(v.lon) && Number.isFinite(v.lat) && Number.isFinite(v.zoom)) return { center: [v.lon, v.lat], zoom: v.zoom };
  } catch { /* stockage indisponible : vue par défaut */ }
  return { center: LA_CIOTAT_CENTER, zoom: 14 };
}

const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

function rasterSource(layerId: string): maplibregl.RasterSourceSpecification {
  const l = LAYERS[layerId];
  return { type: 'raster', tiles: [`ign://${l.id}/{z}/{x}/{y}`], tileSize: 256, maxzoom: l.maxNativeZoom, attribution: l.attribution };
}

export function MapView(props: MapViewProps) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<MlMap | null>(null);
  /** Trace sur laquelle la carte a été cadrée en dernier. */
  const cadree = useRef<number | null>(null);
  const [ready, setReady] = useState(false);
  // Réseau : calque image des zones drones en ligne, contours gardés sur le téléphone sinon.
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(navigator.onLine);
    window.addEventListener('online', on); window.addEventListener('offline', on);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', on); };
  }, []);
  const onDroneZone = useRef(props.onDroneZone);
  onDroneZone.current = props.onDroneZone;
  const onTrailClick = useRef(props.onTrailClick);
  onTrailClick.current = props.onTrailClick;
  const onHikeClick = useRef(props.onHikeClick);
  onHikeClick.current = props.onHikeClick;
  const onC2cClick = useRef(props.onC2cClick);
  onC2cClick.current = props.onC2cClick;
  const onForestClick = useRef(props.onForestClick);
  onForestClick.current = props.onForestClick;
  const onSkiClick = useRef(props.onSkiClick);
  onSkiClick.current = props.onSkiClick;
  const onSkiOpen = useRef(props.onSkiOpen);
  onSkiOpen.current = props.onSkiOpen;
  const onSkiClear = useRef(props.onSkiClear);
  onSkiClear.current = props.onSkiClear;
  const onTopoClick = useRef(props.onTopoClick);
  onTopoClick.current = props.onTopoClick;
  const onTopoOpen = useRef(props.onTopoOpen);
  onTopoOpen.current = props.onTopoOpen;
  const onTravelClick = useRef(props.onTravelClick);
  onTravelClick.current = props.onTravelClick;
  const onTilt = useRef(props.onTilt);
  onTilt.current = props.onTilt;

  useEffect(() => {
    const m = new maplibregl.Map({
      container: el.current!,
      // Rouvre la carte là où on l'avait laissée (sinon La Ciotat).
      ...savedView(),
      maxZoom: DISPLAY_MAX_ZOOM,
      // Vue 3D : au-delà, la carte charge beaucoup de tuiles vers l'horizon.
      maxPitch: 70,
      // Un écran 3x dessine 2,25 fois plus de pixels qu'en 2x pour un gain peu visible sur des cartes raster.
      pixelRatio: Math.min(window.devicePixelRatio, 2),
      fadeDuration: 0,
      attributionControl: { compact: true },
      style: {
        version: 8,
        sources: { scan25: rasterSource('scan25'), planign: rasterSource('planign'), slopes: rasterSource('slopes'), soleil: SOLEIL_SOURCE, drones: rasterSource('drones'),
          recorded: { type: 'geojson', data: EMPTY }, imported: { type: 'geojson', data: EMPTY }, me: { type: 'geojson', data: EMPTY },
          trails: { type: 'geojson', data: EMPTY }, trailEnds: { type: 'geojson', data: EMPTY }, trailSel: { type: 'geojson', data: EMPTY }, wayTypes: { type: 'geojson', data: EMPTY }, c2c: { type: 'geojson', data: EMPTY }, c2cLines: { type: 'geojson', data: EMPTY }, frame: { type: 'geojson', data: EMPTY },
          webHikes: { type: 'geojson', data: EMPTY }, travel: { type: 'geojson', data: EMPTY }, ski: { type: 'geojson', data: EMPTY }, skiPark: { type: 'geojson', data: EMPTY }, skiLines: { type: 'geojson', data: EMPTY }, topos: { type: 'geojson', data: EMPTY }, topoLine: { type: 'geojson', data: EMPTY },
          forests: { type: 'geojson', data: EMPTY, attribution: '© IGN – BD Forêt® V2' }, droneZones: { type: 'geojson', data: EMPTY }, offlineCover: { type: 'geojson', data: EMPTY },
          offlineVeil: { type: 'geojson', data: EMPTY }, offlineEdge: { type: 'geojson', data: EMPTY }, offlineFill: { type: 'geojson', data: EMPTY }, offlineTraces: { type: 'geojson', data: EMPTY }, offlinePlan: { type: 'geojson', data: EMPTY }, offlineSel: { type: 'geojson', data: EMPTY }, relief: RELIEF_SOURCE, swiss: SWISS_SOURCE, espagne: SPAIN_SOURCE, italie: ITALY_SOURCE, autriche: AUSTRIA_SOURCE, allemagne: GERMANY_SOURCE, baviere: BAVARIA_SOURCE },
        layers: [
          { id: 'bg', type: 'background', paint: { 'background-color': '#f2efe6' } },
          // Plan IGN sous le SCAN 25 : en mode Auto, le SCAN 25 apparaît en fondu par-dessus en zoomant.
          { id: 'planign', type: 'raster', source: 'planign' },
          { id: 'scan25', type: 'raster', source: 'scan25' },
          // Carte suisse par-dessus, découpée à la frontière : allumée seulement quand la vue touche la Suisse.
          { id: 'swiss', type: 'raster', source: 'swiss', minzoom: COUNTRY_MAP_FROM, paint: { 'raster-opacity': COUNTRY_FADE }, layout: { visibility: 'none' } },
          // Carte espagnole pareil, allumée seulement quand la vue touche l'Espagne.
          { id: 'espagne', type: 'raster', source: 'espagne', minzoom: COUNTRY_MAP_FROM, paint: { 'raster-opacity': COUNTRY_FADE }, layout: { visibility: 'none' } },
          // Fond OpenStreetMap topo en Italie, pareil (en ligne seulement).
          { id: 'italie', type: 'raster', source: 'italie', minzoom: COUNTRY_MAP_FROM, paint: { 'raster-opacity': COUNTRY_FADE }, layout: { visibility: 'none' } },
          // Autriche : même fond OSM topo, découpé à sa frontière (en ligne seulement).
          { id: 'autriche', type: 'raster', source: 'autriche', minzoom: COUNTRY_MAP_FROM, paint: { 'raster-opacity': COUNTRY_FADE }, layout: { visibility: 'none' } },
          // Reste de l'Allemagne : même fond OSM topo, sous la carte de Bavière qui le recouvre là-bas.
          { id: 'allemagne', type: 'raster', source: 'allemagne', minzoom: COUNTRY_MAP_FROM, paint: { 'raster-opacity': COUNTRY_FADE }, layout: { visibility: 'none' } },
          // Bavière : carte topo officielle, tuiles transparentes hors de Bavière ; la source ne demande rien ailleurs.
          { id: 'baviere', type: 'raster', source: 'baviere', minzoom: COUNTRY_MAP_FROM, paint: { 'raster-opacity': COUNTRY_FADE } },
          // Carte Soleil (Seb, 5/12) : sous les pentes ; la tuile du VPS (mesure, mois) est colorée au vol.
          { id: 'soleil', type: 'raster', source: 'soleil', paint: { 'raster-opacity': 0.55, 'raster-resampling': 'linear' }, layout: { visibility: 'none' } },
          { id: 'slopes', type: 'raster', source: 'slopes', paint: { 'raster-opacity': 0.6 }, layout: { visibility: 'none' } },
          { id: 'drones', type: 'raster', source: 'drones', paint: { 'raster-opacity': 0.7 }, layout: { visibility: 'none' } },
          { id: 'drone-zones', type: 'fill', source: 'droneZones', paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.4 }, layout: { visibility: 'none' } },
          { id: 'drone-zones-line', type: 'line', source: 'droneZones', paint: { 'line-color': ['get', 'color'], 'line-width': 1.5 }, layout: { visibility: 'none' } },
          // Forêts sous les randos : couleur par essence, contour plus soutenu.
          { id: 'forests', type: 'fill', source: 'forests', paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.45 } },
          { id: 'forests-line', type: 'line', source: 'forests', paint: { 'line-color': ['get', 'color'], 'line-width': 1.2 } },
          // Calque « Hors ligne » (maquette « Voile ») : ce qu'on n'a pas est voilé de blanc, ce qu'on a reste net, bordé de vert.
          // Plus de voile blanc sur la carte (Seb, 30/11) : la vraie carte, les tuiles téléchargées juste entourées.
          { id: 'offline-fill', type: 'fill', source: 'offlineFill', paint: { 'fill-color': OFFLINE_GREEN, 'fill-opacity': 0.4, 'fill-antialias': false } },
          { id: 'offline-edge', type: 'line', source: 'offlineEdge', paint: { 'line-color': OFFLINE_GREEN, 'line-width': 2.5 } },
          // Carrés qui n'ont que le Plan IGN (pas le SCAN 25) : entourés de bleu (Seb, 26/11).
          { id: 'offline-plan', type: 'line', source: 'offlinePlan', paint: { 'line-color': OFFLINE_BLUE, 'line-width': 2.5, 'line-offset': 1.5 } },
          // Rectangle de sélection, calque allumé : carrés gardés surlignés, manquants en pointillés, cadre aligné sur les carrés.
          { id: 'offline-sel-own', type: 'fill', source: 'offlineSel', filter: ['==', ['get', 'k'], 'own'], paint: { 'fill-color': OFFLINE_GREEN, 'fill-opacity': 0.4 } },
          { id: 'offline-sel-miss', type: 'line', source: 'offlineSel', filter: ['==', ['get', 'k'], 'miss'], paint: { 'line-color': OFFLINE_GREEN, 'line-width': 2, 'line-dasharray': [3, 2] } },
          // Pastille hors ligne d'une trace (Seb, 03/12) : tuiles qui manquent le long de la trace, pointillés rouges.
          { id: 'offline-sel-manque', type: 'fill', source: 'offlineSel', filter: ['==', ['get', 'k'], 'manque'], paint: { 'fill-color': '#c62828', 'fill-opacity': 0.15 } },
          { id: 'offline-sel-manque-line', type: 'line', source: 'offlineSel', filter: ['==', ['get', 'k'], 'manque'], paint: { 'line-color': '#c62828', 'line-width': 2.5, 'line-dasharray': [3, 2] } },
          { id: 'offline-sel-frame', type: 'line', source: 'offlineSel', filter: ['==', ['get', 'k'], 'frame'], paint: { 'line-color': '#16222f', 'line-width': 3 } },
          { id: 'offline-traces-casing', type: 'line', source: 'offlineTraces', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#fff', 'line-width': 6.5, 'line-opacity': 0.9 } },
          { id: 'offline-traces', type: 'line', source: 'offlineTraces', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': OFFLINE_GREEN, 'line-width': 4 } },
          { id: 'offline-cover', type: 'fill', source: 'offlineCover', paint: { 'fill-color': '#2e9d4a', 'fill-opacity': 0.25 } },
          { id: 'frame', type: 'line', source: 'frame', paint: { 'line-color': '#1d2421', 'line-width': 2, 'line-dasharray': [3, 2] } },
          // Toutes les traces au même trait, net, avec un liseré blanc (Seb, 25/11 : épaisseurs qui varient, trait trop fin).
          { id: 'trails-casing', type: 'line', source: 'trails', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#fff', 'line-width': 6.5, 'line-opacity': 0.9 } },
          { id: 'trails', type: 'line', source: 'trails', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': 4 } },
          // Petites flèches blanches le long des traces : le sens de marche (Seb, 25/11, maquette « Sens de la trace », B).
          { id: 'trails-sens', type: 'symbol', source: 'trails', layout: SENS_LAYOUT },
          // Couche invisible plus large : le doigt n'a pas besoin de tomber pile sur le trait.
          { id: 'trails-hit', type: 'line', source: 'trails', paint: { 'line-color': '#000', 'line-width': 28, 'line-opacity': 0 } },
          { id: 'c2c-lines-casing', type: 'line', source: 'c2cLines', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#fff', 'line-width': 6.5 } },
          { id: 'c2c-lines', type: 'line', source: 'c2cLines', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': 3.5 } },
          { id: 'c2c-lines-hit', type: 'line', source: 'c2cLines', paint: { 'line-color': '#000', 'line-width': 18, 'line-opacity': 0 } },
          { id: 'c2c', type: 'circle', source: 'c2c', paint: { 'circle-radius': 6, 'circle-color': ['get', 'color'], 'circle-stroke-width': 2, 'circle-stroke-color': '#fff' } },
          // Trace choisie bien visible (Seb, 25/11) : halo jaune large sous un liseré blanc.
          { id: 'trail-sel-halo', type: 'line', source: 'trailSel', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffd600', 'line-width': 20, 'line-opacity': 0.85, 'line-blur': 1 } },
          { id: 'trail-sel-casing', type: 'line', source: 'trailSel', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#fff', 'line-width': 10 } },
          { id: 'trail-sel', type: 'line', source: 'trailSel', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': 6 } },
          { id: 'trail-sel-sens', type: 'symbol', source: 'trailSel', layout: SENS_LAYOUT },
          // Liseré sombre : le jaune (chemin) et le gris (hors chemin) restent lisibles sur le SCAN 25.
          { id: 'way-types-casing', type: 'line', source: 'wayTypes', layout: { 'line-cap': 'butt', 'line-join': 'round' }, paint: { 'line-color': '#222', 'line-width': ['+', ['get', 'w'], 2] } },
          { id: 'way-types', type: 'line', source: 'wayTypes', layout: { 'line-cap': 'butt', 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': ['get', 'w'] } },
          // Portions sur GR : tireté rouge au milieu du trait, comme sur le SCAN 25.
          { id: 'way-gr', type: 'line', source: 'wayTypes', filter: ['==', ['get', 'gr'], true], paint: { 'line-color': GR_COLOR, 'line-width': 2, 'line-dasharray': [2, 2] } },
          // Départ (rond vert ▶) et arrivée (damier) de chaque trace, au-dessus des traits.
          { id: 'trail-ends', type: 'symbol', source: 'trailEnds', layout: { 'icon-image': ['case', ['==', ['get', 'k'], 'd'], 'sens-depart', 'sens-arrivee'],
            'icon-allow-overlap': true, 'icon-ignore-placement': true, 'symbol-sort-key': ['case', ['==', ['get', 'k'], 'd'], 1, 0] } },
          { id: 'imported', type: 'line', source: 'imported', paint: { 'line-color': '#7b3fe4', 'line-width': 4, 'line-opacity': 0.8 } },
          { id: 'recorded', type: 'line', source: 'recorded', paint: { 'line-color': '#e4572e', 'line-width': 4 } },
          { id: 'web-hikes', type: 'circle', source: 'webHikes', paint: { 'circle-radius': 8, 'circle-color': '#f28c28', 'circle-stroke-width': 3, 'circle-stroke-color': '#fff' } },
          { id: 'travel-casing', type: 'line', source: 'travel', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#fff', 'line-width': ['case', ['get', 'sel'], 9, 6] } },
          { id: 'travel', type: 'line', source: 'travel', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': ['case', ['get', 'sel'], 6, 3], 'line-opacity': ['case', ['get', 'sel'], 1, 0.6] } },
          { id: 'travel-hit', type: 'line', source: 'travel', paint: { 'line-color': '#000', 'line-width': 18, 'line-opacity': 0 } },
          // Trait sommet ↔ parking et parking (point gris foncé), sous les points des sommets.
          // Traces GPX des sorties (rouge) et itinéraires de leurs topos (vert, pointillé), sous les points ; celles de la sortie choisie plus épaisses.
          { id: 'ski-iti', type: 'line', source: 'skiLines', filter: ['==', ['get', 'k'], 'iti'], layout: { 'line-join': 'round' },
            paint: { 'line-color': '#2e9d4f', 'line-width': ['case', ['get', 'sel'], 4, 2.5], 'line-opacity': ['case', ['get', 'sel'], 0.95, 0.7], 'line-dasharray': [2, 1] } },
          { id: 'ski-trace', type: 'line', source: 'skiLines', filter: ['==', ['get', 'k'], 'trace'], layout: { 'line-cap': 'round', 'line-join': 'round' },
            paint: { 'line-color': '#d7301f', 'line-width': ['case', ['get', 'sel'], 4, 2.5], 'line-opacity': ['case', ['get', 'sel'], 0.95, 0.7] } },
          { id: 'ski-link', type: 'line', source: 'skiPark', filter: ['==', ['geometry-type'], 'LineString'],
            paint: { 'line-color': ['case', ['get', 'sel'], '#7b3fe4', '#1d6fe0'], 'line-width': ['case', ['get', 'sel'], 3, 2], 'line-dasharray': [2, 1.5], 'line-opacity': 0.85 } },
          { id: 'ski-park', type: 'circle', source: 'skiPark', filter: ['==', ['geometry-type'], 'Point'],
            paint: { 'circle-radius': ['case', ['get', 'sel'], 8, 6], 'circle-color': '#3a4a44', 'circle-stroke-width': 3, 'circle-stroke-color': '#fff' } },
          { id: 'topo-line', type: 'line', source: 'topoLine', layout: { 'line-join': 'round' },
            paint: { 'line-color': '#2e9d4f', 'line-width': 4, 'line-opacity': 0.95, 'line-dasharray': [2, 1] } },
          { id: 'topos', type: 'circle', source: 'topos', paint: { 'circle-radius': 8, 'circle-color': '#e07b00', 'circle-stroke-width': 3, 'circle-stroke-color': '#fff' } },
          // Cercle autour des sorties qui ont un tracé (trace de l'auteur ou itinéraire du topo) : il arrive dès qu'on touche le point.
          { id: 'ski-gpx', type: 'circle', source: 'ski', filter: ['get', 'g'],
            paint: { 'circle-radius': 14, 'circle-opacity': 0, 'circle-stroke-width': 3, 'circle-stroke-color': '#1d6fe0' } },
          { id: 'ski', type: 'circle', source: 'ski', paint: { 'circle-radius': 8, 'circle-color': '#1d6fe0', 'circle-stroke-width': 3, 'circle-stroke-color': '#fff' } },
          { id: 'me', type: 'circle', source: 'me', paint: { 'circle-radius': 7, 'circle-color': '#1d6fe0', 'circle-stroke-width': 3, 'circle-stroke-color': '#fff' } },
        ],
      },
    });
    // À plat, carte toujours nord en haut : pas de rotation (demande de Seb).
    // Inclinée (deux doigts vers le haut, ou 🗻) : relief en 3D, sans exagération, et on peut la tourner (Seb, 24/11).
    m.dragRotate.disable();
    m.touchZoomRotate.disableRotation();
    let tilted = false;
    const onView = () => {
      const now = m.getPitch() > 2 || Math.abs(m.getBearing()) > 0.5;
      if (now === tilted) return;
      tilted = now;
      if (now) { m.setTerrain({ source: 'relief', exaggeration: 1 }); m.dragRotate.enable(); m.touchZoomRotate.enableRotation(); }
      else { m.setTerrain(null); m.dragRotate.disable(); m.touchZoomRotate.disableRotation(); }
      onTilt.current?.(now);
    };
    m.on('pitch', onView);
    m.on('rotate', onView);
    // Bouton « me localiser » : 1er appui centre sur ma position et la suit, 2e appui arrête.
    // Le GPS du téléphone ne tourne que tant que le bouton est actif (et jamais appli en arrière-plan).
    const geo = new maplibregl.GeolocateControl({
      positionOptions: { enableHighAccuracy: true, timeout: 20_000, maximumAge: 10_000 },
      trackUserLocation: true,
      showAccuracyCircle: true,
      fitBoundsOptions: { maxZoom: 15 },
    });
    m.addControl(geo, 'top-right'); // son bouton est masqué (CSS) : on passe par QuickButtons
    props.onGeolocate?.(geo);
    m.on('moveend', () => {
      const c = m.getCenter();
      try { localStorage.setItem(VIEW_KEY, JSON.stringify({ lon: c.lng, lat: c.lat, zoom: m.getZoom() })); } catch { /* ignoré */ }
    });
    m.once('idle', () => {
      metrics.firstMapRenderMs = Math.round(performance.now() - metrics.appStart);
      bench('startup', { startup: 'map_idle', ms: metrics.firstMapRenderMs });
    });
    for (const l of ['c2c', 'c2c-lines-hit']) m.on('click', l, (e) => {
      const id = e.features?.[0]?.properties?.id;
      if (id != null) onC2cClick.current?.(Number(id));
    });
    m.on('click', 'web-hikes', (e) => {
      const i = e.features?.[0]?.properties?.i;
      if (i != null) onHikeClick.current?.(Number(i));
    });
    // Appui ailleurs que sur un point, un parking ou une étiquette de sortie : on enlève l'étiquette.
    m.on('click', (e) => {
      if ((e.originalEvent.target as HTMLElement | null)?.closest?.('.ski-tag')) return;
      const layers = ['ski', 'ski-park', 'topos'].filter((l) => m.getLayer(l));
      if (!m.queryRenderedFeatures(e.point, { layers }).length) onSkiClear.current?.();
    });
    m.on('click', 'topos', (e) => {
      const i = e.features?.[0]?.properties?.i;
      if (i != null) onTopoClick.current?.(Number(i));
    });
    m.on('click', 'ski', (e) => {
      const i = e.features?.[0]?.properties?.i;
      if (i != null) onSkiClick.current?.(Number(i));
    });
    // Parking d'une sortie (son nom et son altitude sont dans l'étiquette) : on choisit la sortie.
    m.on('click', 'ski-park', (e) => {
      const i = e.features?.[0]?.properties?.i;
      if (i != null) onSkiClick.current?.(Number(i));
    });
    m.on('click', 'travel-hit', (e) => {
      const i = e.features?.[0]?.properties?.i;
      if (i != null) onTravelClick.current?.(Number(i));
    });
    m.on('click', 'trails-hit', (e) => {
      const id = e.features?.[0]?.properties?.id;
      if (id != null) onTrailClick.current?.(Number(id), { lon: e.lngLat.lng, lat: e.lngLat.lat });
    });
    m.on('click', 'drone-zones', (e) => {
      const t = e.features?.[0]?.properties?.text;
      if (t) onDroneZone.current?.(String(t));
    });
    m.on('click', 'forests', (e) => {
      // Une rando touchée passe avant la forêt dessous.
      if (m.queryRenderedFeatures(e.point, { layers: ['trails-hit', 'web-hikes'] }).length) return;
      const p = e.features?.[0]?.properties;
      if (p) onForestClick.current?.({ essence: String(p.essence), type: String(p.type ?? ''), ha: Number(p.ha) });
    });
    m.on('mouseenter', 'trails-hit', () => { m.getCanvas().style.cursor = 'pointer'; });
    m.on('mouseleave', 'trails-hit', () => { m.getCanvas().style.cursor = ''; });
    m.on('load', () => {
      ajouterImagesSens(m);
      setReady(true);
      props.onMapReady?.(m);
    });
    // Carte suisse : rien en France, allumée dès que la vue touche la Suisse.
    const suisse = () => {
      if (!m.getLayer('swiss')) return;
      const b = m.getBounds();
      m.setLayoutProperty('swiss', 'visibility', viewTouchesSwitzerland([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]) ? 'visible' : 'none');
    };
    m.on('load', suisse);
    m.on('moveend', suisse);
    // Carte espagnole : rien en France, allumée dès que la vue touche l'Espagne.
    const espagne = () => {
      if (!m.getLayer('espagne')) return;
      const b = m.getBounds();
      m.setLayoutProperty('espagne', 'visibility', viewTouchesSpain([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]) ? 'visible' : 'none');
    };
    m.on('load', espagne);
    m.on('moveend', espagne);
    // Fond italien : rien en France, allumé dès que la vue touche l'Italie.
    const italie = () => {
      if (!m.getLayer('italie')) return;
      const b = m.getBounds();
      m.setLayoutProperty('italie', 'visibility', viewTouchesItaly([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]) ? 'visible' : 'none');
    };
    m.on('load', italie);
    m.on('moveend', italie);
    // Fond autrichien : rien en France, allumé dès que la vue touche l'Autriche.
    const autriche = () => {
      if (!m.getLayer('autriche')) return;
      const b = m.getBounds();
      m.setLayoutProperty('autriche', 'visibility', viewTouchesAustria([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]) ? 'visible' : 'none');
    };
    m.on('load', autriche);
    m.on('moveend', autriche);
    // Fond allemand : pareil, allumé dès que la vue touche l'Allemagne.
    const allemagne = () => {
      if (!m.getLayer('allemagne')) return;
      const b = m.getBounds();
      m.setLayoutProperty('allemagne', 'visibility', viewTouchesGermany([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]) ? 'visible' : 'none');
    };
    m.on('load', allemagne);
    m.on('moveend', allemagne);
    // Tuiles des cartes étrangères qui n'arrivent pas : notées dans le journal (« Envoyer le journal »), 30 au plus.
    let erreursPays = 0;
    m.on('error', (e: maplibregl.ErrorEvent & { sourceId?: string; tile?: { tileID?: { canonical?: { z: number; x: number; y: number } } } }) => {
      if (!['swiss', 'espagne', 'italie', 'autriche', 'allemagne', 'baviere'].includes(e.sourceId ?? '') || erreursPays++ >= 30) return;
      const c = e.tile?.tileID?.canonical;
      noter('carte', e.sourceId, c ? `${c.z}/${c.x}/${c.y}` : '', `zoom ${m.getZoom().toFixed(1)}`, String(e.error?.message ?? e.error).slice(0, 200));
    });
    // Et, hors de France en gros plan, quelles cartes étrangères sont allumées et chargées (20 lignes au plus).
    let vuesPays = 0;
    m.on('moveend', () => {
      const c = m.getCenter();
      if (m.getZoom() < 11 || vuesPays >= 20) return;
      const b = BAVARIA_BBOX, enBaviere = c.lng >= b[0] && c.lng <= b[2] && c.lat >= b[1] && c.lat <= b[3];
      const etat = ['swiss', 'espagne', 'italie', 'autriche', 'allemagne', ...(enBaviere ? ['baviere'] : [])]
        .filter((id) => m.getLayer(id) && m.getLayoutProperty(id, 'visibility') !== 'none')
        .map((id) => `${id}${m.isSourceLoaded(id) ? '' : ' (en cours)'}`);
      if (!etat.length) return;
      vuesPays++;
      noter('carte', `${c.lng.toFixed(3)},${c.lat.toFixed(3)} zoom ${m.getZoom().toFixed(1)}`, etat.join(', '));
    });
    map.current = m;
    return () => m.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const auto = props.baseLayer === 'auto';
    m.setLayoutProperty('scan25', 'visibility', props.baseLayer !== 'planign' ? 'visible' : 'none');
    m.setLayoutProperty('planign', 'visibility', props.baseLayer !== 'scan25' ? 'visible' : 'none');
    // Auto : le Plan IGN n'est plus demandé au-delà du zoom 13, le SCAN 25 pas en dessous du zoom 12.
    m.setLayerZoomRange('planign', 0, auto ? AUTO_PLAN_UNTIL : 24);
    m.setLayerZoomRange('scan25', auto ? AUTO_SCAN_FROM : 0, 24);
    m.setPaintProperty('scan25', 'raster-opacity',
      auto ? ['interpolate', ['linear'], ['zoom'], AUTO_SCAN_FROM, 0, AUTO_PLAN_UNTIL, 1] : 1);
    m.setLayoutProperty('slopes', 'visibility', props.showSlopes ? 'visible' : 'none');
    m.setLayoutProperty('soleil', 'visibility', props.soleil ? 'visible' : 'none');
    if (props.soleil) {
      const src = m.getSource('soleil') as maplibregl.RasterTileSource, t = soleilTiles(props.soleil.mesure, props.soleil.mois);
      if (src.tiles?.[0] !== t[0]) src.setTiles(t);
    }
    m.setLayoutProperty('drones', 'visibility', props.showDrones && online ? 'visible' : 'none');
    for (const id of ['drone-zones', 'drone-zones-line']) m.setLayoutProperty(id, 'visibility', props.showDrones && !online ? 'visible' : 'none');
  }, [props.baseLayer, props.showSlopes, props.soleil?.mesure, props.soleil?.mois, props.showDrones, online, ready]);

  useEffect(() => {
    if (!ready) return;
    (map.current!.getSource('droneZones') as GeoJSONSource).setData(props.droneZones);
  }, [props.droneZones, ready]);

  useEffect(() => {
    if (!ready) return;
    (map.current!.getSource('offlineCover') as GeoJSONSource).setData(props.offlineCover ?? EMPTY);
  }, [props.offlineCover, ready]);

  useEffect(() => {
    if (!ready) return;
    const m = map.current!, l = props.offlineLayer;
    (m.getSource('offlineVeil') as GeoJSONSource).setData(l?.veil ?? EMPTY);
    (m.getSource('offlineEdge') as GeoJSONSource).setData(l?.edge ?? EMPTY);
    (m.getSource('offlineFill') as GeoJSONSource).setData(l?.fill ?? EMPTY);
    (m.getSource('offlineTraces') as GeoJSONSource).setData(l?.traces ?? EMPTY);
    (m.getSource('offlinePlan') as GeoJSONSource).setData(l?.plan ?? EMPTY);
  }, [props.offlineLayer, ready]);

  useEffect(() => {
    if (!props.visible || !ready) return;
    (map.current!.getSource('recorded') as GeoJSONSource).setData(toLineString(props.recorded));
  }, [props.recorded, props.visible, ready]);

  useEffect(() => {
    if (!ready) return;
    const m = map.current!;
    (m.getSource('imported') as GeoJSONSource).setData(props.imported.length ? toLineString(props.imported) : EMPTY);
    if (props.imported.length) {
      const b = new maplibregl.LngLatBounds();
      props.imported.forEach((p) => b.extend([p.lon, p.lat]));
      m.fitBounds(b, { padding: 40, duration: 0 });
    }
  }, [props.imported, ready]);

  useEffect(() => {
    if (!ready) return;
    const m = map.current!;
    (m.getSource('trails') as GeoJSONSource).setData(trailsGeoJson(props.trails));
    (m.getSource('trailEnds') as GeoJSONSource).setData(trailEndsGeoJson(props.trails));
    (m.getSource('frame') as GeoJSONSource).setData(props.frame ? bboxPolygon(props.frame) : EMPTY);
  }, [props.trails, props.frame, ready]);

  useEffect(() => {
    if (!ready) return;
    (map.current!.getSource('forests') as GeoJSONSource).setData(forestsGeoJson(props.forests, props.forestFilter));
  }, [props.forests, props.forestFilter, ready]);

  useEffect(() => {
    if (!ready) return;
    const m = map.current!;
    (m.getSource('webHikes') as GeoJSONSource).setData(webHikesGeoJson(props.webHikes));
    m.setPaintProperty('web-hikes', 'circle-color',
      ['case', ['==', ['get', 'i'], props.selectedHike ?? -1], '#7b3fe4', '#f28c28']);
    m.setPaintProperty('web-hikes', 'circle-radius', ['case', ['==', ['get', 'i'], props.selectedHike ?? -1], 11, 8]);
  }, [props.webHikes, props.selectedHike, ready]);

  useEffect(() => {
    if (!ready) return;
    const m = map.current!;
    // Couleur des pistes selon la longueur, la même pour le point de départ et le tracé.
    const seuils = props.c2cSeuils ?? [20, 35, 55];
    const coul = couleursPistes(props.c2cPoints ?? [], seuils);
    (m.getSource('c2c') as GeoJSONSource).setData({ type: 'FeatureCollection', features: (props.c2cPoints ?? []).map((p) => ({
      type: 'Feature', properties: { id: p.id, color: coul.get(p.id) }, geometry: { type: 'Point', coordinates: [p.lon, p.lat] } })) });
    (m.getSource('c2cLines') as GeoJSONSource).setData({ type: 'FeatureCollection', features: (props.c2cLines ?? []).map((l) => ({
      type: 'Feature', properties: { id: l.id, color: coul.get(l.id) ?? SANS_LONGUEUR }, geometry: { type: 'LineString', coordinates: l.line.map((p) => [p.lon, p.lat]) } })) });
  }, [props.c2cPoints, props.c2cLines, props.c2cSeuils, ready]);

  useEffect(() => {
    if (!ready) return;
    (map.current!.getSource('wayTypes') as GeoJSONSource).setData({ type: 'FeatureCollection', features: (props.wayLines ?? []).map((w) => ({
      type: 'Feature', properties: { color: WAY_COLOR[w.type], w: isWide(w.type) ? 7 : 3.5, gr: w.gr }, geometry: { type: 'LineString', coordinates: w.coords } })) });
  }, [props.wayLines, ready]);

  useEffect(() => {
    if (!ready) return;
    const m = map.current!;
    const t = props.selectedTrail;
    (m.getSource('trailSel') as GeoJSONSource).setData(t ? trailsGeoJson([t]) : EMPTY);
    // On cadre seulement quand on choisit une AUTRE trace : pendant qu'on la modifie (ronds, prolonger, recoller),
    // la carte ne bouge pas toute seule (Seb, 25/11 : « il ne doit pas dézoomer »).
    const nouvelle = t?.id !== cadree.current;
    cadree.current = t?.id ?? null;
    if (t && nouvelle) {
      const b = new maplibregl.LngLatBounds();
      t.segments.forEach((s) => s.forEach((p) => b.extend([p.lon, p.lat])));
      // Haut : barres « fond de carte » et « Y aller » ; bas : le panneau ouvert.
      // La messagerie descendue sur la carte (Seb, 27/11) cache le bas comme un panneau.
      const sheet = Math.max(document.querySelector('.sheet')?.getBoundingClientRect().height ?? 0,
        document.querySelector('.buddies.coulisse')?.getBoundingClientRect().height ?? 0);
      const h = m.getContainer().clientHeight;
      // Mes traces (id négatif) : leur menu du bas mesure environ 300 px.
      const bottom = Math.min(Math.max(sheet, t.id < 0 ? 300 : 0) + 20, h - 200);
      m.fitBounds(b, { padding: { top: 140, left: 30, right: 70, bottom: Math.max(20, bottom) }, duration: 800 });
    }
  }, [props.selectedTrail, ready]);

  // Itinéraires du voyage : le choisi par-dessus ; on cadre la carte sur tous quand ils arrivent.
  useEffect(() => {
    if (!ready) return;
    const m = map.current!;
    const rs = props.travelRoutes ?? [];
    const sel = props.travelSel ?? 0;
    const order = rs.map((r, i) => ({ r, i })).sort((a, b) => Number(a.i === sel) - Number(b.i === sel));
    (m.getSource('travel') as GeoJSONSource).setData({ type: 'FeatureCollection', features: order.map(({ r, i }) => ({
      type: 'Feature', properties: { i, color: r.color, sel: i === sel }, geometry: { type: 'LineString', coordinates: r.coords } })) });
  }, [props.travelRoutes, props.travelSel, ready]);
  useEffect(() => {
    const rs = props.travelRoutes ?? [];
    if (!ready || !rs.length) return;
    const b = new maplibregl.LngLatBounds();
    rs.forEach((r) => r.coords.forEach((c) => b.extend(c)));
    const panel = document.querySelector('.travel')?.getBoundingClientRect().height ?? 0;
    const h = map.current!.getContainer().clientHeight;
    map.current!.fitBounds(b, { padding: { top: 30, left: 30, right: 70, bottom: Math.max(30, Math.min(panel + 20, h - 220)) }, duration: 800 });
  }, [props.travelRoutes, ready]);

  useEffect(() => {
    if (!ready) return;
    const m = map.current!;
    (m.getSource('ski') as GeoJSONSource).setData({ type: 'FeatureCollection', features: (props.skiOutings ?? []).map((o, i) => ({
      type: 'Feature', properties: { i, g: !!(o.gpx || o.iti), c: o.id < 0 }, geometry: { type: 'Point', coordinates: [o.lon, o.lat] } })) });
    const sel = props.skiSel ?? -1;
    (m.getSource('skiLines') as GeoJSONSource).setData({ type: 'FeatureCollection', features: (props.skiOutings ?? []).flatMap((o, i) =>
      // Un seul tracé par sortie, même couleur (Seb) : la trace de l'auteur, sinon l'itinéraire du topo.
      [o.trace && o.trace.length > 1 ? o.trace : o.itineraire].filter((c) => c && c.length > 1).map((c) =>
        ({ type: 'Feature' as const, properties: { i, k: 'trace', sel: i === sel }, geometry: { type: 'LineString' as const, coordinates: c as [number, number][] } }))) });
    // Seulement les points des sorties ; le parking (point et trait) de la sortie choisie seulement.
    const so = props.skiOutings?.[sel];
    (m.getSource('skiPark') as GeoJSONSource).setData({ type: 'FeatureCollection', features: so?.parking ? [
      { type: 'Feature' as const, properties: { i: sel, sel: true }, geometry: { type: 'LineString' as const, coordinates: [[so.lon, so.lat], [so.parking.lon, so.parking.lat]] } },
      { type: 'Feature' as const, properties: { i: sel, sel: true }, geometry: { type: 'Point' as const, coordinates: [so.parking.lon, so.parking.lat] } },
    ] : [] });
    m.setPaintProperty('ski', 'circle-color', ['case', ['==', ['get', 'i'], sel], '#7b3fe4', ['get', 'c'], '#0e7c86', '#1d6fe0']);
    m.setPaintProperty('ski', 'circle-radius', ['case', ['==', ['get', 'i'], sel], 11, 8]);
    m.setPaintProperty('ski-gpx', 'circle-stroke-color', ['case', ['==', ['get', 'i'], sel], '#7b3fe4', '#1d6fe0']);
    m.setPaintProperty('ski-gpx', 'circle-radius', ['case', ['==', ['get', 'i'], sel], 17, 14]);
    const o = props.skiOutings?.[sel];
    // Sortie choisie : la carte ne bouge pas (demandé par Seb : le parking s'affiche, même s'il sort de l'écran) ;
    // seulement si le sommet n'est pas à l'écran (choisi ailleurs), on centre dessus, une fois par choix.
    const key = o ? String(o.id) : null;
    if (key === skiFocused.current) return;
    skiFocused.current = key;
    if (o && !m.getBounds().contains([o.lon, o.lat])) m.easeTo({ center: [o.lon, o.lat], duration: 600 });
  }, [props.skiOutings, props.skiSel, ready]);

  const skiFocused = useRef<string | null>(null);
  // Étiquette de la sortie choisie (nom, étoiles, skiabilité) et de son parking, à côté de leurs points.
  const skiMarkers = useRef<maplibregl.Marker[]>([]);
  useEffect(() => {
    const m = map.current;
    skiMarkers.current.forEach((k) => k.remove());
    skiMarkers.current = [];
    if (!m) return;
    // Étiquettes posées en haut à gauche, décalées par placeLabels pour éviter les chevauchements (sortie choisie d'abord).
    const tags: { mk: maplibregl.Marker; el: HTMLElement; ll: [number, number]; sel: boolean; park?: boolean }[] = [];
    const add = (el: HTMLElement, ll: [number, number], sel: boolean) => {
      const mk = new maplibregl.Marker({ element: el, anchor: 'top-left', offset: [13, -8] }).setLngLat(ll).addTo(m);
      skiMarkers.current.push(mk); tags.push({ mk, el, ll, sel, park: el.classList.contains('park') });
    };
    // Un appui sur un point montre l'étiquette de cette sortie (et de son parking) ; un appui sur l'étiquette ouvre la fiche.
    const i = props.skiSel ?? -1, o = props.skiOutings?.[i];
    if (o) {
      const el = document.createElement('div');
      el.className = 'ski-tag sel';
      el.textContent = outingLabel(o);
      el.onclick = () => onSkiOpen.current?.(i);
      add(el, [o.lon, o.lat], true);
      if (o.parking) {
        const p = document.createElement('div');
        p.className = 'ski-tag park sel';
        const pp = document.createElement('b');
        pp.className = 'park-p'; pp.textContent = 'P';
        p.append(pp, parkingText(o.parking));
        p.onclick = () => onSkiOpen.current?.(i);
        add(p, [o.parking.lon, o.parking.lat], true);
      }
    }
    const layout = () => {
      if (!tags.length) return;
      const pts = tags.map((t) => m.project(t.ll));
      const c = m.getContainer();
      // Écran sans la colonne d'icônes de droite (≈ 70 px).
      const offs = placeLabels(tags.map((t, n) => ({ x: pts[n].x, y: pts[n].y, w: t.el.offsetWidth, h: t.el.offsetHeight })), pts,
        { w: c.clientWidth - 70, h: c.clientHeight });
      tags.forEach((t, n) => t.mk.setOffset(offs[n]));
    };
    m.on('moveend', layout);
    requestAnimationFrame(layout);
    return () => { m.off('moveend', layout); };
  }, [props.skiOutings, props.skiSel, ready]);

  // Topos : points (départs), le choisi en violet avec une étiquette « nom / ski, D+, orientation » qui ouvre la fiche.
  const topoMarker = useRef<maplibregl.Marker | null>(null);
  useEffect(() => {
    if (!ready) return;
    const m = map.current!;
    const sel = props.topoSel ?? -1;
    (m.getSource('topos') as GeoJSONSource).setData({ type: 'FeatureCollection', features: (props.topos ?? []).flatMap((t, i) =>
      t.depart?.lat != null && t.depart.lon != null ? [{ type: 'Feature' as const, properties: { i, c: t.id < 0 }, geometry: { type: 'Point' as const, coordinates: [t.depart.lon, t.depart.lat] } }] : []) });
    // Itinéraires Camptocamp (numéro négatif) en bleu-vert, comme leur pastille dans les listes.
    m.setPaintProperty('topos', 'circle-color', ['case', ['==', ['get', 'i'], sel], '#7b3fe4', ['get', 'c'], '#0e7c86', '#e07b00']);
    m.setPaintProperty('topos', 'circle-radius', ['case', ['==', ['get', 'i'], sel], 11, 8]);
    topoMarker.current?.remove(); topoMarker.current = null;
    const t = props.topos?.[sel];
    // Itinéraire GPX du topo choisi (vert pointillé, comme les itinéraires des sorties).
    (m.getSource('topoLine') as GeoJSONSource).setData({ type: 'FeatureCollection', features: t?.trace && t.trace.length > 1
      ? [{ type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: t.trace } }] : [] });
    if (t?.depart?.lat != null && t.depart.lon != null) {
      const el = document.createElement('div');
      el.className = 'ski-tag sel topo-tag';
      el.textContent = `${t.nom}\n${topoLine(t)}`;
      el.onclick = () => onTopoOpen.current?.(sel);
      topoMarker.current = new maplibregl.Marker({ element: el, anchor: 'top-left', offset: [13, -8] }).setLngLat([t.depart.lon, t.depart.lat]).addTo(m);
    }
  }, [props.topos, props.topoSel, ready]);

  const slopeMarkers = useRef<maplibregl.Marker[]>([]);
  useEffect(() => {
    const m = map.current;
    slopeMarkers.current.forEach((k) => k.remove());
    slopeMarkers.current = [];
    if (!m) return;
    for (const t of props.slopeTags ?? []) {
      const el = document.createElement('div');
      const a = Math.abs(t.deg);
      el.className = `slope-tag ${a >= 17 ? 'steep' : a >= 9 ? 'mid' : ''}`; // ≥ 30 % rouge, ≥ 16 % orange
      el.textContent = t.text;
      slopeMarkers.current.push(new maplibregl.Marker({ element: el }).setLngLat([t.lon, t.lat]).addTo(m));
    }
  }, [props.slopeTags]);

  const cursorMarker = useRef<maplibregl.Marker | null>(null);
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const c = props.cursor;
    if (!c) { cursorMarker.current?.remove(); cursorMarker.current = null; return; }
    if (!cursorMarker.current) {
      const el = document.createElement('div');
      el.className = 'slope-marker';
      cursorMarker.current = new maplibregl.Marker({ element: el });
    }
    cursorMarker.current.setLngLat([c.lon, c.lat]).addTo(m);
  }, [props.cursor]);

  useEffect(() => {
    const p = props.position;
    if (!p || !props.visible || !ready) return;
    const m = map.current!;
    (m.getSource('me') as GeoJSONSource).setData({ type: 'Point', coordinates: [p.lon, p.lat] });
    if (props.follow) m.jumpTo({ center: [p.lon, p.lat] });
  }, [props.position, props.follow, props.visible, ready]);

  return <div ref={el} className="map" />;
}
