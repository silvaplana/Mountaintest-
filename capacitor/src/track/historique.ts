/**
 * 🕓 Où étais-je à telle heure ? (Seb, 3/12 : placer les photos par leur heure.) Les traces enregistrées sur ce
 * téléphone sont gardées ici avec l'heure de chaque point (un point toutes les 15 s, 120 jours), car « Mes traces »
 * ne garde que le tracé. Une photo sans lieu est posée sur le point de cette heure-là, à 10 min près.
 */
import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import type { TrackPoint } from './gpx';

const FICHIER = 'tracks/historique.json';
const PAS_MS = 15_000;
const GARDE_MS = 120 * 86_400_000;
/** Écart au plus entre l'heure de la photo et un point de la trace. */
export const ECART_MS = 10 * 60_000;

/** [heure (ms), lon, lat], dans l'ordre des heures. */
export type Passage = [number, number, number];

let cache: Passage[] | null = null;
let file: Promise<unknown> = Promise.resolve();

export async function lireHistorique(): Promise<Passage[]> {
  if (cache) return cache;
  try {
    const raw = Capacitor.isNativePlatform()
      ? ((await Filesystem.readFile({ directory: Directory.Data, path: FICHIER, encoding: Encoding.UTF8 })).data as string)
      : localStorage.getItem(FICHIER);
    cache = raw ? JSON.parse(raw) : [];
  } catch { cache = []; }
  return cache!;
}

/** Ajoute à l'historique les points d'un enregistrement (ceux plus récents que le dernier gardé). */
export function ajouterPassages(h: Passage[], points: TrackPoint[], maintenant = Date.now()): Passage[] {
  const l = h.filter((p) => p[0] > maintenant - GARDE_MS);
  let dernier = l.at(-1)?.[0] ?? 0;
  for (const p of points) {
    if (p.time == null || p.time < dernier + PAS_MS) continue;
    l.push([p.time, Math.round(p.lon * 1e5) / 1e5, Math.round(p.lat * 1e5) / 1e5]);
    dernier = p.time;
  }
  return l;
}

/** Garde les points d'un enregistrement (appelé à chaque sauvegarde de l'enregistrement en cours). */
export function garderHistorique(points: TrackPoint[]): Promise<unknown> {
  file = file.then(async () => {
    const avant = await lireHistorique();
    const h = ajouterPassages(avant, points);
    if (h.length === avant.length && h.at(-1)?.[0] === avant.at(-1)?.[0]) return;
    cache = h;
    const data = JSON.stringify(h);
    if (Capacitor.isNativePlatform()) {
      await Filesystem.writeFile({ directory: Directory.Data, path: FICHIER, data, encoding: Encoding.UTF8, recursive: true });
    } else {
      try { localStorage.setItem(FICHIER, data); } catch { /* stockage indisponible */ }
    }
  }).catch(() => undefined);
  return file;
}

/** Heure d'une photo (AAAA-MM-JJTHH:MM:SS, heure du téléphone) en ms ; NaN si illisible. */
export const heurePhoto = (prise_le: string) => new Date(prise_le.slice(0, 19)).getTime();

/** Le point de la trace à l'heure t (entre deux points proches, à mi-chemin), ou null si aucun à 10 min près. */
export function ouEtaisJe(h: Passage[], t: number): { lon: number; lat: number } | null {
  if (!h.length || !Number.isFinite(t)) return null;
  let a = 0, b = h.length - 1;
  while (a < b) { const m = (a + b) >> 1; if (h[m][0] < t) a = m + 1; else b = m; }
  // h[a] : premier point à l'heure t ou après ; h[a - 1] : le dernier avant.
  const apres = h[a][0] >= t ? h[a] : null, avant = h[a][0] >= t ? h[a - 1] : h[a];
  if (avant && apres && apres[0] - avant[0] <= 2 * ECART_MS && apres[0] > avant[0]) {
    const k = (t - avant[0]) / (apres[0] - avant[0]);
    return { lon: avant[1] + k * (apres[1] - avant[1]), lat: avant[2] + k * (apres[2] - avant[2]) };
  }
  const p = [avant, apres].filter((x): x is Passage => !!x && Math.abs(x[0] - t) <= ECART_MS)
    .sort((x, y) => Math.abs(x[0] - t) - Math.abs(y[0] - t))[0];
  return p ? { lon: p[1], lat: p[2] } : null;
}
