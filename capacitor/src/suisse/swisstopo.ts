// Carte nationale suisse au 1:25 000 (swisstopo, données ouvertes, gratuites, usage commercial permis,
// mention « © Data: swisstopo »). Code à part de celui de l'IGN : en France, rien ne change.
// - La couche n'est allumée que si la vue touche la Suisse, et ses tuiles ne sont demandées que dans
//   le rectangle de la Suisse.
// - Chaque tuile est découpée au tracé de la frontière : hors de Suisse elle est transparente, la carte
//   IGN reste dessous telle quelle. Les tuiles entièrement hors de Suisse ne sont jamais demandées.
// Frontière : contour OpenStreetMap simplifié (paquet geo-maps « countries-land-100m »), environ 100 m près.
import * as maplibregl from 'maplibre-gl';
import type { Bbox, LayerDef } from '../config';
import { getTileStore } from '../tiles/offlineStore';
import type { TileCoord } from '../tiles/tileMath';
import FRONTIERE from './frontiere.json';

export const SWISS_LAYER: LayerDef = {
  id: 'swiss',
  label: 'Carte suisse (1:25 000)',
  wmtsLayer: 'ch.swisstopo.pixelkarte-farbe',
  format: 'image/jpeg',
  ext: 'jpg',
  needsKey: false,
  maxNativeZoom: 17,
  attribution: '© Data: swisstopo',
};

const RING = FRONTIERE as [number, number][];
export const SWISS_BBOX: Bbox = [5.9559, 45.818, 10.4923, 47.8085];

export const swissTileUrl = (t: TileCoord) =>
  `https://wmts.geo.admin.ch/1.0.0/${SWISS_LAYER.wmtsLayer}/default/current/3857/${t.z}/${t.x}/${t.y}.jpeg`;

const tileLon = (x: number, z: number) => (x / 2 ** z) * 360 - 180;
const tileLat = (y: number, z: number) => (180 / Math.PI) * Math.atan(Math.sinh(Math.PI - (2 * Math.PI * y) / 2 ** z));

/** Bbox [ouest, sud, est, nord] d'une tuile. */
function tileBbox(t: TileCoord): Bbox {
  return [tileLon(t.x, t.z), tileLat(t.y + 1, t.z), tileLon(t.x + 1, t.z), tileLat(t.y, t.z)];
}

const overlaps = (a: Bbox, b: Bbox) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];

export function inSwitzerland(lon: number, lat: number): boolean {
  let inside = false;
  for (let i = 0, j = RING.length - 1; i < RING.length; j = i++) {
    const [xi, yi] = RING[i], [xj, yj] = RING[j];
    if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** La tuile est-elle hors de Suisse, dedans, ou à cheval sur la frontière (à découper) ? */
export function swissPart(t: TileCoord): 'out' | 'in' | 'edge' {
  const b = tileBbox(t);
  if (!overlaps(b, SWISS_BBOX)) return 'out';
  for (let i = 0, j = RING.length - 1; i < RING.length; j = i++) {
    const [xi, yi] = RING[i], [xj, yj] = RING[j];
    const seg: Bbox = [Math.min(xi, xj), Math.min(yi, yj), Math.max(xi, xj), Math.max(yi, yj)];
    if (overlaps(seg, b)) return 'edge';
  }
  return inSwitzerland((b[0] + b[2]) / 2, (b[1] + b[3]) / 2) ? 'in' : 'out';
}

/** La vue (bbox) touche-t-elle la Suisse ? Sinon la couche reste éteinte. */
export const viewTouchesSwitzerland = (view: Bbox) => overlaps(view, SWISS_BBOX);

/** Tuiles à télécharger pour la Suisse parmi celles d'une zone : aucune pour une zone en France. */
export const swissTiles = (tiles: TileCoord[]) => tiles.filter((t) => swissPart(t) !== 'out');

/** Rend transparente la partie de la tuile hors de Suisse (PNG). */
async function maskTile(data: ArrayBuffer, t: TileCoord): Promise<ArrayBuffer> {
  const img = await createImageBitmap(new Blob([data]));
  const c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  const g = c.getContext('2d')!;
  g.drawImage(img, 0, 0);
  const n = 2 ** t.z, w = img.width;
  g.globalCompositeOperation = 'destination-in';
  g.beginPath();
  RING.forEach(([lon, lat], i) => {
    const r = (lat * Math.PI) / 180;
    const px = (((lon + 180) / 360) * n - t.x) * w;
    const py = (((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n - t.y) * w;
    if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
  });
  g.closePath();
  g.fill();
  const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/png'));
  if (!blob) throw new Error('PNG');
  return blob.arrayBuffer();
}

/** Tuile entièrement transparente (hors de Suisse). */
let empty: Promise<ArrayBuffer> | null = null;
function emptyTile(): Promise<ArrayBuffer> {
  empty ??= new Promise<ArrayBuffer>((ok, ko) => {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 256;
    c.toBlob((b) => (b ? b.arrayBuffer().then(ok) : ko(new Error('PNG'))), 'image/png');
  });
  return empty;
}

/**
 * Protocole « swiss://<z>/<x>/<y> » : disque d'abord, réseau ensuite, comme les cartes IGN,
 * puis découpe à la frontière.
 */
export function registerSwissProtocol(opts: { cacheViewedTiles: () => boolean }) {
  maplibregl.addProtocol('swiss', async (params, abort) => {
    const [z, x, y] = params.url.slice('swiss://'.length).split('/').map(Number);
    const tile = { z, x, y };
    const part = swissPart(tile);
    if (part === 'out') return { data: await emptyTile() };
    const store = await getTileStore(SWISS_LAYER);
    let data = await store.read(tile);
    if (!data) {
      const res = await fetch(swissTileUrl(tile), { signal: abort.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      data = await res.arrayBuffer();
      if (opts.cacheViewedTiles()) store.put(tile, data).catch(() => {});
    }
    return { data: part === 'edge' ? await maskTile(data, tile) : data };
  });
}

export const SWISS_SOURCE: maplibregl.RasterSourceSpecification = {
  type: 'raster', tiles: ['swiss://{z}/{x}/{y}'], tileSize: 256, maxzoom: SWISS_LAYER.maxNativeZoom,
  bounds: SWISS_BBOX, attribution: SWISS_LAYER.attribution,
};
