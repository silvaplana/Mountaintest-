// Carte « Soleil » (Seb, 5/12) : soleil reçu par jour, mois par mois, ombres du relief comprises, en énergie
// (« plein soleil ») ou en durée. Tuiles calculées une fois sur le VPS (deploy/comptes/soleil.py), une par mesure et par
// mois, en gris (0 = rien, sinon 1 + quarts d'heure). Le téléphone les garde (hors ligne) et les colore ici.
import * as maplibregl from 'maplibre-gl';
import { API_URL } from '../compte/auth';
import type { LayerDef } from '../config';
import { getTileStore } from '../tiles/offlineStore';
import type { TileCoord } from '../tiles/tileMath';
import { TILE } from './dem';
import { duree } from './horizon';
import { sunPosition } from './sun';

/** Énergie (minutes de « plein soleil ») ou durée (minutes au soleil), comme la case « intensité » de CalTopo. */
export type Mesure = 'energie' | 'duree';

export const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
export const SOLEIL_MIN_ZOOM = 10;
/** Calculé au zoom 13 (≈ 13 m) sur le VPS ; agrandi au-delà. */
export const SOLEIL_MAX_ZOOM = 13;
/** Une unité de la tuile = un quart d'heure ; 0 = pas de données. */
export const UNITE_MIN = 15;
export const minutesDe = (v: number) => (v ? (v - 1) * UNITE_MIN : null);
export const soleilUrl = (m: Mesure, mois: number) => (t: TileCoord) => `${API_URL}/soleil/${m}/${mois}/${t.z}/${t.x}/${t.y}.png`;
/** Mois proposé d'abord : celui du jour. */
export const moisDuJour = (d = new Date()) => d.getMonth() + 1;

const layers = new Map<string, LayerDef>();
/** Un magasin hors ligne par mesure et par mois (même découpage de tuiles). */
export function soleilLayer(m: Mesure, mois: number): LayerDef {
  const id = `soleil-${m}-${String(mois).padStart(2, '0')}`;
  let l = layers.get(id);
  if (!l) {
    l = { id, label: `Ensoleillement, ${MOIS[mois - 1]} (${m === 'energie' ? 'énergie' : 'durée'})`, wmtsLayer: id, format: 'image/png', ext: 'png',
      needsKey: false, maxNativeZoom: SOLEIL_MAX_ZOOM, attribution: 'Ensoleillement : calcul Mountain Buddies sur relief IGN' };
    layers.set(id, l);
  }
  return l;
}

export const COULEURS = ['#283ca0', '#5a96d7', '#c8dcaa', '#facd50', '#f07828'];
/** Part du maximum du mois aux limites des plages (bleu foncé → orange). */
const PARTS: Record<Mesure, number[]> = { energie: [0.15, 0.35, 0.55, 0.75], duree: [0.2, 0.4, 0.6, 0.8] };

/**
 * Le maximum du mois à 45° N, le 15 : durée du jour (horizon plat) ou énergie d'une face tournée vers le soleil de midi.
 * Les plages de la légende en sont des parts : chaque mois garde ses 5 couleurs (décembre n'est pas tout bleu).
 */
export function maxDuMois(m: Mesure, mois: number): number {
  const lat = 45, lon = 6;
  const midi = sunPosition(new Date(Date.UTC(2027, mois - 1, 15, 11, 36)), lat, lon);
  const a0 = (midi.azimuth * Math.PI) / 180, h0 = (midi.altitude * Math.PI) / 180;
  const n = [Math.sin(a0) * Math.cos(h0), Math.cos(a0) * Math.cos(h0), Math.sin(h0)];
  let total = 0;
  for (let min = 0; min < 1440; min += 5) {
    const s = sunPosition(new Date(Date.UTC(2027, mois - 1, 15, 0, min) + 150_000), lat, lon);
    if (s.altitude <= 0) continue;
    if (m === 'duree') { total += 5; continue; }
    const a = (s.azimuth * Math.PI) / 180, h = (s.altitude * Math.PI) / 180;
    const cos = n[0] * Math.sin(a) * Math.cos(h) + n[1] * Math.cos(a) * Math.cos(h) + n[2] * Math.sin(h);
    const am = 1 / (Math.sin(h) + 0.50572 * (s.altitude + 6.07995) ** -1.6364);
    if (cos > 0) total += 5 * cos * 0.75 ** (am - 1);
  }
  return total;
}

export interface Plage { color: string; court: string; max: number }
/** Les 5 plages du mois, du moins de soleil au plus de soleil (limites arrondies au quart d'heure). */
export function plages(m: Mesure, mois: number): Plage[] {
  const max = maxDuMois(m, mois);
  const lim = PARTS[m].map((p) => Math.max(15, Math.round((p * max) / 15) * 15));
  return COULEURS.map((color, i) => ({
    color,
    max: i < lim.length ? lim[i] : Infinity,
    court: i === 0 ? `moins de ${duree(lim[0])}` : i === lim.length ? `plus de ${duree(lim[i - 1])}` : `${duree(lim[i - 1])} à ${duree(lim[i])}`,
  }));
}

const hex = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const tables = new Map<string, Uint8Array>();
/** Table de couleur : valeur de la tuile (0-255) → RGB, pour une mesure et un mois. */
function table(m: Mesure, mois: number): Uint8Array {
  const k = `${m}${mois}`;
  let t = tables.get(k);
  if (!t) {
    const p = plages(m, mois);
    t = new Uint8Array(256 * 3);
    for (let v = 1; v < 256; v++) t.set(hex(p.find((x) => minutesDe(v)! < x.max)!.color), v * 3);
    tables.set(k, t);
  }
  return t;
}

/** Pixels de la tuile du VPS (gris) → couleurs (transparent sans données). */
export function colorer(rgba: Uint8ClampedArray, m: Mesure, mois: number): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(rgba.length);
  const t = table(m, mois);
  for (let i = 0; i < rgba.length; i += 4) {
    const v = rgba[i];
    if (!v) continue;
    out[i] = t[v * 3]; out[i + 1] = t[v * 3 + 1]; out[i + 2] = t[v * 3 + 2]; out[i + 3] = 255;
  }
  return out;
}

async function pixels(buf: ArrayBuffer): Promise<Uint8ClampedArray | null> {
  try {
    const img = await createImageBitmap(new Blob([buf], { type: 'image/png' }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    const c = document.createElement('canvas');
    c.width = TILE; c.height = TILE;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(img, 0, 0);
    return g.getImageData(0, 0, TILE, TILE).data;
  } catch {
    return null;
  }
}

/** Une tuile du VPS (disque d'abord, réseau ensuite, gardée) ; null si elle n'existe pas (plaine, mer, pas calculée). */
export async function loadSoleilTile(m: Mesure, mois: number, t: TileCoord, signal?: AbortSignal): Promise<Uint8ClampedArray | null> {
  const store = await getTileStore(soleilLayer(m, mois));
  const local = await store.read(t).catch(() => null);
  // Une tuile vide gardée par une version d'avant (calcul pas encore fait) est redemandée.
  if (local?.byteLength) return pixels(local);
  const res = await fetch(soleilUrl(m, mois)(t), { signal }).catch((e) => { if (signal?.aborted) throw e; return null; });
  if (!res || !res.ok) return null;
  // 204 (rien ici, ou pas encore calculé) : rien de gardé, pour la reprendre une fois le calcul fait.
  if (res.status !== 200) return null;
  const buf = await res.arrayBuffer();
  await store.put(t, buf).catch(() => {});
  return pixels(buf);
}

/** Valeur (minutes par jour) d'un point, lue dans la tuile du zoom 13 ; null sans donnée. */
export async function soleilAuPoint(lon: number, lat: number, m: Mesure, mois: number): Promise<number | null> {
  const z = SOLEIL_MAX_ZOOM, n = 2 ** z;
  const fx = ((lon + 180) / 360) * n, fy = ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n;
  const px = await loadSoleilTile(m, mois, { z, x: Math.floor(fx), y: Math.floor(fy) });
  if (!px) return null;
  return minutesDe(px[(Math.floor((fy % 1) * TILE) * TILE + Math.floor((fx % 1) * TILE)) * 4]);
}

async function toPng(rgba: Uint8ClampedArray<ArrayBuffer>): Promise<ArrayBuffer> {
  const c = document.createElement('canvas');
  c.width = TILE; c.height = TILE;
  c.getContext('2d')!.putImageData(new ImageData(rgba, TILE, TILE), 0, 0);
  const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/png'));
  if (!blob) throw new Error('PNG');
  return blob.arrayBuffer();
}

/** Protocole « soleil://<mesure>/<mois>/<z>/<x>/<y> » : la tuile du VPS colorée. */
export function registerSoleilProtocol() {
  maplibregl.addProtocol('soleil', async (params, abort) => {
    const [m, mois, z, x, y] = params.url.slice('soleil://'.length).split('/');
    const px = await loadSoleilTile(m as Mesure, Number(mois), { z: Number(z), x: Number(x), y: Number(y) }, abort.signal);
    if (!px) throw new Error('soleil absent');
    return { data: await toPng(colorer(px, m as Mesure, Number(mois))) };
  });
}

export const soleilTiles = (m: Mesure, mois: number) => [`soleil://${m}/${mois}/{z}/{x}/{y}`];
export const SOLEIL_SOURCE: maplibregl.RasterSourceSpecification = {
  type: 'raster', tiles: soleilTiles('energie', 1), tileSize: TILE, minzoom: SOLEIL_MIN_ZOOM, maxzoom: SOLEIL_MAX_ZOOM,
  attribution: 'Ensoleillement : calcul Mountain Buddies sur relief IGN',
};
