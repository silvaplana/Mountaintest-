// Carte topographique officielle de Bavière (DTK de la Bayerische Vermessungsverwaltung) : gratuite, usage
// commercial permis dans les applis, mention obligatoire. En ligne seulement : les conditions ne disent rien du hors
// ligne (à demander au LDBV). En France, rien ne change : la source ne demande des tuiles que dans la Bavière.
// Vue de loin, les tuiles sont blanches hors de Bavière (elles cachaient l'Autriche, captures du 3/12) : chaque tuile
// est donc découpée au tracé du Land, comme l'Autriche (autriche/osmTopo.ts).
// Tracé : Natural Earth (Länder, 1:10 M) recoupé avec la frontière de l'Allemagne (allemagne/frontiere.json).
import * as maplibregl from 'maplibre-gl';
import type { Bbox } from '../config';
import type { TileCoord } from '../tiles/tileMath';
import FRONTIERE from './frontiere.json';

export const BAVARIA_ATTRIBUTION = '© Bayerische Vermessungsverwaltung, GeoBasis-DE / BKG';

const RINGS = FRONTIERE as [number, number][][];
const ringBbox = (r: [number, number][]): Bbox => [
  Math.min(...r.map((p) => p[0])), Math.min(...r.map((p) => p[1])), Math.max(...r.map((p) => p[0])), Math.max(...r.map((p) => p[1])),
];
const RING_BBOXES = RINGS.map(ringBbox);
export const BAVARIA_BBOX: Bbox = RING_BBOXES[0];

/** Tuiles de la carte topo (couche by_amtl_karte, Web Mercator « smerc »), réparties sur 4 serveurs. */
export const bavariaTileUrls = [1, 2, 3, 4].map((n) => `https://wmtsod${n}.bayernwolke.de/wmts/by_amtl_karte/smerc/{z}/{x}/{y}`);
const bavariaTileUrl = (t: TileCoord) => bavariaTileUrls[(t.x + t.y) % 4].replace('{z}', String(t.z)).replace('{x}', String(t.x)).replace('{y}', String(t.y));

const tileLon = (x: number, z: number) => (x / 2 ** z) * 360 - 180;
const tileLat = (y: number, z: number) => (180 / Math.PI) * Math.atan(Math.sinh(Math.PI - (2 * Math.PI * y) / 2 ** z));

/** Bbox [ouest, sud, est, nord] d'une tuile. */
function tileBbox(t: TileCoord): Bbox {
  return [tileLon(t.x, t.z), tileLat(t.y + 1, t.z), tileLon(t.x + 1, t.z), tileLat(t.y, t.z)];
}

const overlaps = (a: Bbox, b: Bbox) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];

export function inBavaria(lon: number, lat: number): boolean {
  let inside = false;
  for (const ring of RINGS) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

/** La tuile est-elle hors de Bavière, dedans, ou à cheval sur la frontière (à découper) ? */
export function bavariaPart(t: TileCoord): 'out' | 'in' | 'edge' {
  const b = tileBbox(t);
  if (!overlaps(b, BAVARIA_BBOX)) return 'out';
  for (let k = 0; k < RINGS.length; k++) {
    if (!overlaps(b, RING_BBOXES[k])) continue;
    const ring = RINGS[k];
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      const seg: Bbox = [Math.min(xi, xj), Math.min(yi, yj), Math.max(xi, xj), Math.max(yi, yj)];
      if (overlaps(seg, b)) return 'edge';
    }
  }
  return inBavaria((b[0] + b[2]) / 2, (b[1] + b[3]) / 2) ? 'in' : 'out';
}


/** Rend transparente la partie de la tuile hors de Bavière (PNG). */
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

/** Tuile entièrement transparente (hors de Bavière). */
let empty: Promise<ArrayBuffer> | null = null;
function emptyTile(): Promise<ArrayBuffer> {
  empty ??= new Promise<ArrayBuffer>((ok, ko) => {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 256;
    c.toBlob((b) => (b ? b.arrayBuffer().then(ok) : ko(new Error('PNG'))), 'image/png');
  });
  return empty;
}

/** Protocole « baviere://<z>/<x>/<y> » : réseau seulement, puis découpe au tracé de la Bavière. */
export function registerBavariaProtocol() {
  maplibregl.addProtocol('baviere', async (params, abort) => {
    const [z, x, y] = params.url.slice('baviere://'.length).split('/').map(Number);
    const tile = { z, x, y };
    const part = bavariaPart(tile);
    if (part === 'out') return { data: await emptyTile() };
    const res = await fetch(bavariaTileUrl(tile), { signal: abort.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.arrayBuffer();
    return { data: part === 'edge' ? await maskTile(data, tile) : data };
  });
}

export const BAVARIA_SOURCE: maplibregl.RasterSourceSpecification = {
  type: 'raster', tiles: ['baviere://{z}/{x}/{y}'], tileSize: 256, maxzoom: 16, bounds: BAVARIA_BBOX, attribution: BAVARIA_ATTRIBUTION,
};
