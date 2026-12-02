// Fond OpenStreetMap topo dans le reste de l'Allemagne (OpenTopoMap) : seule la Bavière sert sa carte topo
// officielle (baviere/dtk.ts, dessinée par-dessus) ; TopPlusOpen est trop pauvre en montagne (captures du 2/12/2026).
// Même code que l'Autriche (autriche/osmTopo.ts).
// En France, rien ne change.
// - La couche n'est allumée que si la vue touche l'Allemagne, et ses tuiles ne sont demandées que là.
// - Chaque tuile est découpée au tracé de la frontière : hors d’Allemagne elle est transparente.
// - En ligne seulement : OpenTopoMap interdit le téléchargement de zones entières, donc pas de hors ligne.
// Frontière : contour OpenStreetMap (paquet geo-maps « countries-land-100m »), à 100 m près.
import * as maplibregl from 'maplibre-gl';
import type { Bbox } from '../config';
import type { TileCoord } from '../tiles/tileMath';
import FRONTIERE from './frontiere.json';

export const GERMANY_ATTRIBUTION = 'Carte : © OpenStreetMap, SRTM | Rendu : © OpenTopoMap (CC-BY-SA)';
const GERMANY_MAX_ZOOM = 17;

/** Contour du pays et de ses grandes îles. */
const RINGS = FRONTIERE as [number, number][][];
const ringBbox = (r: [number, number][]): Bbox => [
  Math.min(...r.map((p) => p[0])), Math.min(...r.map((p) => p[1])), Math.max(...r.map((p) => p[0])), Math.max(...r.map((p) => p[1])),
];
const RING_BBOXES = RINGS.map(ringBbox);
export const GERMANY_BBOX: Bbox = [
  Math.min(...RING_BBOXES.map((b) => b[0])), Math.min(...RING_BBOXES.map((b) => b[1])),
  Math.max(...RING_BBOXES.map((b) => b[2])), Math.max(...RING_BBOXES.map((b) => b[3])),
];

/** Tuile OpenTopoMap, répartie sur ses trois serveurs a, b, c. */
export const germanyTileUrl = (t: TileCoord) => `https://${'abc'[(t.x + t.y) % 3]}.tile.opentopomap.org/${t.z}/${t.x}/${t.y}.png`;

const tileLon = (x: number, z: number) => (x / 2 ** z) * 360 - 180;
const tileLat = (y: number, z: number) => (180 / Math.PI) * Math.atan(Math.sinh(Math.PI - (2 * Math.PI * y) / 2 ** z));

/** Bbox [ouest, sud, est, nord] d'une tuile. */
function tileBbox(t: TileCoord): Bbox {
  return [tileLon(t.x, t.z), tileLat(t.y + 1, t.z), tileLon(t.x + 1, t.z), tileLat(t.y, t.z)];
}

const overlaps = (a: Bbox, b: Bbox) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];

export function inGermany(lon: number, lat: number): boolean {
  let inside = false;
  for (const ring of RINGS) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

/** La tuile est-elle hors d’Allemagne, dedans, ou à cheval sur la frontière (à découper) ? */
export function germanyPart(t: TileCoord): 'out' | 'in' | 'edge' {
  const b = tileBbox(t);
  if (!overlaps(b, GERMANY_BBOX)) return 'out';
  for (let k = 0; k < RINGS.length; k++) {
    if (!overlaps(b, RING_BBOXES[k])) continue;
    const ring = RINGS[k];
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      const seg: Bbox = [Math.min(xi, xj), Math.min(yi, yj), Math.max(xi, xj), Math.max(yi, yj)];
      if (overlaps(seg, b)) return 'edge';
    }
  }
  return inGermany((b[0] + b[2]) / 2, (b[1] + b[3]) / 2) ? 'in' : 'out';
}

/** La vue (bbox) touche-t-elle l'Allemagne ? Sinon la couche reste éteinte. */
export const viewTouchesGermany = (view: Bbox) => RING_BBOXES.some((b) => overlaps(view, b));

/** Rend transparente la partie de la tuile hors d’Allemagne (PNG). */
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

/** Tuile entièrement transparente (hors d’Allemagne). */
let empty: Promise<ArrayBuffer> | null = null;
function emptyTile(): Promise<ArrayBuffer> {
  empty ??= new Promise<ArrayBuffer>((ok, ko) => {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 256;
    c.toBlob((b) => (b ? b.arrayBuffer().then(ok) : ko(new Error('PNG'))), 'image/png');
  });
  return empty;
}

/** Protocole « allemagne://<z>/<x>/<y> » : réseau seulement, puis découpe à la frontière. */
export function registerGermanyProtocol() {
  maplibregl.addProtocol('allemagne', async (params, abort) => {
    const [z, x, y] = params.url.slice('allemagne://'.length).split('/').map(Number);
    const tile = { z, x, y };
    const part = germanyPart(tile);
    if (part === 'out') return { data: await emptyTile() };
    const res = await fetch(germanyTileUrl(tile), { signal: abort.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.arrayBuffer();
    return { data: part === 'edge' ? await maskTile(data, tile) : data };
  });
}

export const GERMANY_SOURCE: maplibregl.RasterSourceSpecification = {
  type: 'raster', tiles: ['allemagne://{z}/{x}/{y}'], tileSize: 256, maxzoom: GERMANY_MAX_ZOOM,
  bounds: GERMANY_BBOX, attribution: GERMANY_ATTRIBUTION,
};
