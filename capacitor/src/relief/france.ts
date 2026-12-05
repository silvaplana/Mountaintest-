// Où le relief IGN (RGE ALTI) fait foi. Une tuile entièrement en France métropolitaine garde exactement
// le relief IGN d'avant ; ailleurs, les trous de l'IGN (pas de donnée hors de France) sont bouchés par
// le relief suisse ou mondial. Contour : Natural Earth 1:10 m (domaine public), France métropolitaine et Corse.
import type { Bbox } from '../config';
import type { TileCoord } from '../tiles/tileMath';
import RINGS from './france.json';

const FRANCE = RINGS as [number, number][][];

/** Rectangles où l'IGN a du relief : métropole + Corse, puis les départements d'outre-mer. */
const IGN_ZONES: Bbox[] = [
  [-5.3, 41.3, 9.7, 51.2],
  [-61.9, 15.8, -60.9, 16.6], // Guadeloupe
  [-61.3, 14.3, -60.7, 15], // Martinique
  [-54.7, 2, -51.5, 5.9], // Guyane
  [55.1, -21.5, 55.9, -20.8], // La Réunion
  [44.9, -13.1, 45.4, -12.5], // Mayotte
];

/** Marge (degrés, ~2 km) : une tuile à moins de 2 km du contour n'est pas « en pleine France ». */
const MARGIN = 0.02;

const tileLon = (x: number, z: number) => (x / 2 ** z) * 360 - 180;
const tileLat = (y: number, z: number) => (180 / Math.PI) * Math.atan(Math.sinh(Math.PI - (2 * Math.PI * y) / 2 ** z));
export const tileBbox = (t: TileCoord): Bbox => [tileLon(t.x, t.z), tileLat(t.y + 1, t.z), tileLon(t.x + 1, t.z), tileLat(t.y, t.z)];
const overlaps = (a: Bbox, b: Bbox) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];

function inRing(ring: [number, number][], lon: number, lat: number): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export const inFrance = (lon: number, lat: number) => FRANCE.some((r) => inRing(r, lon, lat));

/** La tuile est-elle entièrement en France (loin du contour) ? Alors rien ne change pour elle. */
export function inFullFrance(t: TileCoord): boolean {
  const b0 = tileBbox(t);
  if (!overlaps(b0, IGN_ZONES[0])) return false;
  const b: Bbox = [b0[0] - MARGIN, b0[1] - MARGIN, b0[2] + MARGIN, b0[3] + MARGIN];
  for (const ring of FRANCE) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if (overlaps([Math.min(xi, xj), Math.min(yi, yj), Math.max(xi, xj), Math.max(yi, yj)], b)) return false;
    }
  }
  return inFrance((b0[0] + b0[2]) / 2, (b0[1] + b0[3]) / 2);
}

/** L'IGN peut-il avoir du relief dans cette tuile ? Sinon on ne le lui demande pas. */
export const inIgnZone = (t: TileCoord) => { const b = tileBbox(t); return IGN_ZONES.some((z) => overlaps(b, z)); };
