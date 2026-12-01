// Carte topographique nationale espagnole (IGN España, couche MTN du WMTS « mapa-raster »,
// licence CC BY 4.0, mention « CC BY 4.0 ign.es »). Code à part de celui de l'IGN : en France, rien ne change.
// - La couche n'est allumée que si la vue touche l'Espagne, et ses tuiles ne sont demandées que là.
// - Chaque tuile est découpée au tracé de la frontière : hors d'Espagne elle est transparente, la carte
//   IGN reste dessous telle quelle. Les tuiles entièrement hors d'Espagne ne sont jamais demandées.
// Frontière : contour OpenStreetMap (paquet geo-maps « countries-land-100m »), à 100 m près le long de la
// France et d'Andorre ; côtes, Portugal et îles (Baléares, Canaries) simplifiés à 1 km environ.
import * as maplibregl from 'maplibre-gl';
import type { Bbox, LayerDef } from '../config';
import { getTileStore } from '../tiles/offlineStore';
import type { TileCoord } from '../tiles/tileMath';
import FRONTIERE from './frontiere.json';

export const SPAIN_LAYER: LayerDef = {
  id: 'espagne',
  label: 'Carte espagnole (IGN España)',
  wmtsLayer: 'MTN',
  format: 'image/jpeg',
  ext: 'jpg',
  needsKey: false,
  maxNativeZoom: 17,
  attribution: 'CC BY 4.0 ign.es',
};

/** Péninsule d'abord, puis les îles. */
const RINGS = FRONTIERE as [number, number][][];
const ringBbox = (r: [number, number][]): Bbox => [
  Math.min(...r.map((p) => p[0])), Math.min(...r.map((p) => p[1])), Math.max(...r.map((p) => p[0])), Math.max(...r.map((p) => p[1])),
];
const RING_BBOXES = RINGS.map(ringBbox);
export const SPAIN_BBOX: Bbox = [
  Math.min(...RING_BBOXES.map((b) => b[0])), Math.min(...RING_BBOXES.map((b) => b[1])),
  Math.max(...RING_BBOXES.map((b) => b[2])), Math.max(...RING_BBOXES.map((b) => b[3])),
];

export const spainTileUrl = (t: TileCoord) =>
  `https://www.ign.es/wmts/mapa-raster?service=WMTS&request=GetTile&version=1.0.0&layer=${SPAIN_LAYER.wmtsLayer}&style=default` +
  `&tilematrixset=GoogleMapsCompatible&tilematrix=${t.z}&tilerow=${t.y}&tilecol=${t.x}&format=${SPAIN_LAYER.format}`;

const tileLon = (x: number, z: number) => (x / 2 ** z) * 360 - 180;
const tileLat = (y: number, z: number) => (180 / Math.PI) * Math.atan(Math.sinh(Math.PI - (2 * Math.PI * y) / 2 ** z));

/** Bbox [ouest, sud, est, nord] d'une tuile. */
function tileBbox(t: TileCoord): Bbox {
  return [tileLon(t.x, t.z), tileLat(t.y + 1, t.z), tileLon(t.x + 1, t.z), tileLat(t.y, t.z)];
}

const overlaps = (a: Bbox, b: Bbox) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];

export function inSpain(lon: number, lat: number): boolean {
  let inside = false;
  for (const ring of RINGS) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

/** La tuile est-elle hors d'Espagne, dedans, ou à cheval sur la frontière (à découper) ? */
export function spainPart(t: TileCoord): 'out' | 'in' | 'edge' {
  const b = tileBbox(t);
  if (!overlaps(b, SPAIN_BBOX)) return 'out';
  for (let k = 0; k < RINGS.length; k++) {
    if (!overlaps(b, RING_BBOXES[k])) continue;
    const ring = RINGS[k];
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      const seg: Bbox = [Math.min(xi, xj), Math.min(yi, yj), Math.max(xi, xj), Math.max(yi, yj)];
      if (overlaps(seg, b)) return 'edge';
    }
  }
  return inSpain((b[0] + b[2]) / 2, (b[1] + b[3]) / 2) ? 'in' : 'out';
}

/** La vue (bbox) touche-t-elle l'Espagne ? Sinon la couche reste éteinte. */
export const viewTouchesSpain = (view: Bbox) => RING_BBOXES.some((b) => overlaps(view, b));

/** Tuiles à télécharger pour l'Espagne parmi celles d'une zone : aucune pour une zone en France. */
export const spainTiles = (tiles: TileCoord[]) => tiles.filter((t) => spainPart(t) !== 'out');

/** Rend transparente la partie de la tuile hors d'Espagne (PNG). */
async function maskTile(data: ArrayBuffer, t: TileCoord): Promise<ArrayBuffer> {
  const img = await createImageBitmap(new Blob([data]));
  const c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  const g = c.getContext('2d')!;
  g.drawImage(img, 0, 0);
  const n = 2 ** t.z, w = img.width;
  g.globalCompositeOperation = 'destination-in';
  g.beginPath();
  for (const ring of RINGS) {
    ring.forEach(([lon, lat], i) => {
      const r = (lat * Math.PI) / 180;
      const px = (((lon + 180) / 360) * n - t.x) * w;
      const py = (((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n - t.y) * w;
      if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
    });
    g.closePath();
  }
  g.fill();
  const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/png'));
  if (!blob) throw new Error('PNG');
  return blob.arrayBuffer();
}

/** Tuile entièrement transparente (hors d'Espagne). */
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
 * Protocole « espagne://<z>/<x>/<y> » : disque d'abord, réseau ensuite, comme les cartes IGN,
 * puis découpe à la frontière.
 */
export function registerSpainProtocol(opts: { cacheViewedTiles: () => boolean }) {
  maplibregl.addProtocol('espagne', async (params, abort) => {
    const [z, x, y] = params.url.slice('espagne://'.length).split('/').map(Number);
    const tile = { z, x, y };
    const part = spainPart(tile);
    if (part === 'out') return { data: await emptyTile() };
    const store = await getTileStore(SPAIN_LAYER);
    let data = await store.read(tile);
    if (!data) {
      const res = await fetch(spainTileUrl(tile), { signal: abort.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      data = await res.arrayBuffer();
      if (opts.cacheViewedTiles()) store.put(tile, data).catch(() => {});
    }
    return { data: part === 'edge' ? await maskTile(data, tile) : data };
  });
}

export const SPAIN_SOURCE: maplibregl.RasterSourceSpecification = {
  type: 'raster', tiles: ['espagne://{z}/{x}/{y}'], tileSize: 256, maxzoom: SPAIN_LAYER.maxNativeZoom,
  bounds: SPAIN_BBOX, attribution: SPAIN_LAYER.attribution,
};
