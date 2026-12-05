// Sommets et relief autour de moi pour la vue « Sommets » (spec/sommets-camera.md).
// Les noms viennent de ceux gardés sur le téléphone (BD TOPO + OpenStreetMap, places/placeNames.ts) et, s'il y a
// du réseau, des sommets OpenStreetMap avec leur altitude. Le relief est celui des ombres (shade/dem.ts, RGE ALTI),
// lu sur le téléphone d'abord : la zone mise hors ligne suffit, sans réseau.
import type { Bbox } from '../config';
import { gridFor, loadGrid, TILE, type DemGrid } from '../shade/dem';
import { localNames, normalize } from '../places/placeNames';
import { OVERPASS_URLS } from '../trails/osmTrails';
import { distAz, type Peak, type Sampler } from './horizon';

/** Rayon regardé autour de moi : au-delà, les sommets sont trop petits à l'écran. */
export const RAYON_M = 30_000;
/** Natures des noms gardés qui désignent un sommet (OSM « sommet », BD TOPO « Sommet », « Pic », « Montagne »). */
const NATURES = new Set(['sommet', 'pic', 'montagne', 'volcan']);

export function bboxAutour(lon: number, lat: number, m: number): Bbox {
  const dLat = m / 110_540, dLon = m / (111_320 * Math.cos((lat * Math.PI) / 180));
  return [lon - dLon, lat - dLat, lon + dLon, lat + dLat];
}

/** Un sommet sans altitude connue : on la lira sur le relief. */
export interface Candidat { name: string; lon: number; lat: number; ele: number | null }

async function sommetsOsm(b: Bbox, signal?: AbortSignal): Promise<Candidat[]> {
  const q = `[out:json][timeout:25];node["natural"~"^(peak|volcano)$"]["name"](${b[1]},${b[0]},${b[3]},${b[2]});out;`;
  for (const url of OVERPASS_URLS) {
    try {
      const res = await fetch(url, { method: 'POST', body: new URLSearchParams({ data: q }), signal });
      if (!res.ok) continue;
      const j = (await res.json()) as { elements?: { lon: number; lat: number; tags?: Record<string, string> }[] };
      return (j.elements ?? []).map((e) => {
        const t = e.tags ?? {};
        const ele = parseFloat((t.ele ?? '').replace(',', '.'));
        return { name: (t['name:fr'] ?? t.name ?? '').trim(), lon: e.lon, lat: e.lat, ele: Number.isFinite(ele) ? ele : null };
      }).filter((c) => c.name);
    } catch { if (signal?.aborted) throw new Error('arrêté'); }
  }
  return [];
}

/** Sommets à moins de RAYON_M : ceux d'OpenStreetMap (avec altitude) d'abord, puis ceux gardés, sans doublons. */
export async function sommetsAutour(lon: number, lat: number, signal?: AbortSignal): Promise<Candidat[]> {
  const b = bboxAutour(lon, lat, RAYON_M);
  const enLigne = navigator.onLine ? await sommetsOsm(b, signal).catch(() => []) : [];
  const gardes = (await localNames()).filter((p) => NATURES.has(normalize(p[1])))
    .map((p): Candidat => ({ name: p[0], lon: p[2], lat: p[3], ele: null }));
  const out: Candidat[] = [];
  for (const c of [...enLigne, ...gardes]) {
    if (distAz(lon, lat, c.lon, c.lat).d > RAYON_M) continue;
    const k = normalize(c.name);
    // Même nom à moins de 300 m : le même sommet (la position d'OSM et celle de l'IGN diffèrent un peu).
    if (out.some((o) => normalize(o.name) === k && distAz(o.lon, o.lat, c.lon, c.lat).d < 300)) continue;
    out.push(c);
  }
  return out;
}

/** Le relief autour de moi, en tuiles de 50 m environ (zoom 11), lu sur le téléphone ou téléchargé. */
export function reliefAutour(lon: number, lat: number, signal?: AbortSignal, onTile?: (done: number, total: number) => void): Promise<DemGrid> {
  return loadGrid(gridFor(bboxAutour(lon, lat, RAYON_M), 12, 64), signal, onTile);
}

/** Altitude du relief en un point (interpolée entre les 4 mailles voisines) ; null là où on ne l'a pas. */
export function sampler(g: DemGrid): Sampler {
  const n = 2 ** g.spec.z * TILE;
  return (lon, lat) => {
    const r = (lat * Math.PI) / 180;
    const px = ((lon + 180) / 360) * n - g.spec.x0 * TILE - 0.5;
    const py = ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n - g.spec.y0 * TILE - 0.5;
    const i = Math.floor(px), j = Math.floor(py);
    if (i < 0 || j < 0 || i + 1 >= g.w || j + 1 >= g.h) return null;
    const fx = px - i, fy = py - j;
    const a = g.dem[j * g.w + i], b = g.dem[j * g.w + i + 1], c = g.dem[(j + 1) * g.w + i], d = g.dem[(j + 1) * g.w + i + 1];
    // 0 = pas de donnée (hors de France, ou tuile manquante).
    if (!a || !b || !c || !d) return null;
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
  };
}

/** Altitude d'un sommet lue sur le relief : le plus haut point à 100 m autour (le relief lissé arrondit les pointes). */
export function altitudeSommet(s: Sampler, lon: number, lat: number): number | null {
  const dLat = 100 / 110_540, dLon = 100 / (111_320 * Math.cos((lat * Math.PI) / 180));
  let best: number | null = null;
  for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
    const h = s(lon + (i * dLon) / 2, lat + (j * dLat) / 2);
    if (h != null && (best == null || h > best)) best = h;
  }
  return best;
}

/** Les candidats avec une altitude : celle d'OSM si on l'a, sinon celle du relief ; sans aucune, on les laisse. */
export function avecAltitude(cs: Candidat[], s: Sampler): Peak[] {
  const out: Peak[] = [];
  for (const c of cs) {
    const ele = c.ele ?? altitudeSommet(s, c.lon, c.lat);
    if (ele != null) out.push({ name: c.name, lon: c.lon, lat: c.lat, ele: Math.round(ele) });
  }
  return out;
}
